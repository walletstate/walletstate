package online.walletstate.wallets.deposits.http

import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}

import online.walletstate.wallets.api.{AccountId, AssetId, EntryDescription}
import online.walletstate.wallets.deposits.domain.*
import online.walletstate.wallets.entries.domain.PositiveAmount
import online.walletstate.wallets.instruments.domain.{TaxAmount, WithheldTax}
import online.walletstate.wallets.instruments.http.WithheldTaxValidation
import zio.prelude.Validation

import java.time.LocalDate
import scala.util.Try
object DepositsValidation {

  private val Date = Rule.Pattern("date")

  private val date: Constraint[String, LocalDate] = new Constraint[String, LocalDate] {
    val rules: List[Rule] = List(Date)

    def validate(raw: String): Validation[Rule, LocalDate] =
      Try(LocalDate.parse(raw.trim)).fold(_ => Validation.fail(Date), Validation.succeed(_))
  }

  private def pass[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  private def under(prefix: String)(v: FieldViolation): FieldViolation = v.copy(field = s"$prefix.${v.field}")

  private def optionalNested[In, A, B](name: String, get: In => Option[A], inner: Validator[A, B]): Validator[In, Option[B]] =
    Validator(
      inner.fields.map(under(name)),
      in =>
        get(in).fold[Validation[FieldViolation, Option[B]]](Validation.succeed(None))(a => inner.run(a).map(Some(_)).mapError(under(name)))
    )

  // The count's upper limit depends on the unit.
  private val term: Validator[TermBody, Term] =
    Validator(
      TermUnit.constraint.rules.map(FieldViolation("unit", _)) ++
        List(
          FieldViolation("count", Rule.Min(1)),
          FieldViolation("count", Rule.Max(Term.MaxMonths)),
          FieldViolation("count", Rule.Max(Term.MaxDays))
        ),
      t => {
        val unit  = TermUnit.constraint.validate(t.unit).mapError(FieldViolation("unit", _))
        val limit = unit.toOption.fold(Term.MaxDays)(Term.maxCount)
        val count = Constraint.range(1, limit).validate(t.count).mapError(FieldViolation("count", _))
        Validation.validateWith(unit, count)((u, c) => Term(c, u))
      }
    )

  private val rateStep: Validator[RateBody, RateStep] =
    Validator(
      Validator.field("from", (r: RateBody) => r.from, date),
      Validator.field("rate", (r: RateBody) => r.rate, Rate.constraint)
    )(RateStep.apply)

  // A rate cannot take effect before the deposit is opened.
  private val ratesAfterOpening: Validator[DepositTermsBody, Unit] =
    Validator(
      List(FieldViolation("rates[].from", Rule.Matches("openedOn"))),
      b => {
        val early = for {
          opened <- Try(LocalDate.parse(b.openedOn.trim)).toOption.toList
          (r, i) <- b.rates.zipWithIndex
          from   <- Try(LocalDate.parse(r.from.trim)).toOption.toList if from.isBefore(opened)
        } yield FieldViolation(s"rates[$i].from", Rule.Matches("openedOn"))
        Validation.validateAll(early.map(Validation.fail(_))).unit
      }
    )

  private val rates: Validator[DepositTermsBody, List[RateStep]] =
    Validator(
      Validator.field("rates", (b: DepositTermsBody) => b.rates, Constraint.size[RateBody](maxLength = DepositTerms.MaxRates)),
      Validator.each("rates", (b: DepositTermsBody) => b.rates, rateStep),
      Validator.unique("rates", (b: DepositTermsBody) => b.rates, (r: RateBody) => r.from.trim, ".from"),
      ratesAfterOpening
    )((_, steps, _, _) => steps.sortBy(_.from))

  private val taxes: Validator[DepositTermsBody, List[WithheldTax]] =
    WithheldTaxValidation.list("taxes", (b: DepositTermsBody) => b.taxes)

  val terms: Validator[DepositTermsBody, DepositTermsData] =
    Validator(
      Validator(
        pass[DepositTermsBody, AssetId](_.asset),
        Validator.field("openedOn", (b: DepositTermsBody) => b.openedOn, date),
        optionalNested("term", (b: DepositTermsBody) => b.term, term),
        pass[DepositTermsBody, Boolean](_.autoRenew)
      )((asset, opened, t, renew) => (asset, opened, t, renew)),
      Validator(
        rates,
        Validator.field("dayCount", (b: DepositTermsBody) => b.dayCount, DayCount.constraint),
        Validator.field("interestPeriod", (b: DepositTermsBody) => b.interestPeriod, InterestPeriod.constraint),
        Validator.field("interestTo", (b: DepositTermsBody) => b.interestTo, InterestTo.constraint)
      )((r, d, p, t) => (r, d, p, t)),
      Validator(
        pass[DepositTermsBody, Option[AccountId]](_.payoutAccount),
        pass[DepositTermsBody, AccountId](_.incomeAccount),
        taxes
      )((payout, income, ts) => (payout, income, ts))
    ) { case ((asset, opened, t, renew), (r, d, p, to), (payout, income, ts)) =>
      DepositTermsData(asset, opened, t, renew, r, d, p, to, payout, income, ts)
    }
      .ensure[DepositTermsBody]("autoRenew", Rule.Matches("term"))(b => !b.autoRenew || b.term.isDefined)
      .ensure[DepositTermsBody]("interestPeriod", Rule.Matches("term"))(b => b.interestPeriod.trim != "AtMaturity" || b.term.isDefined)
      .ensure[DepositTermsBody]("payoutAccount", Rule.Matches("interestTo"))(b => (b.interestTo.trim == "Payout") == b.payoutAccount.isDefined)

  val schedule: Validator[ScheduleQuery, Option[LocalDate]] =
    Validator.field("until", (q: ScheduleQuery) => q.until, Constraint.optional(date))

  // A blank description is no description.
  private val description: Validator[AccrualBody, Option[EntryDescription]] =
    Validator.field(
      "description",
      (b: AccrualBody) => b.description.map(_.trim).filter(_.nonEmpty),
      Constraint.optional(EntryDescription.constraint)
    )

  val accrual: Validator[AccrualBody, AccrualData] =
    Validator(
      Validator.field("to", (b: AccrualBody) => b.to, date),
      Validator.field("gross", (b: AccrualBody) => b.gross, Constraint.optional(PositiveAmount.constraint)),
      Validator(
        Validator.eachValue("taxes", (b: AccrualBody) => b.taxes.getOrElse(Nil), TaxAmount.constraint),
        pass[AccrualBody, Boolean](_.taxes.isDefined)
      )((list, present) => Option.when(present)(list)),
      description
    )(AccrualData.apply)
}
