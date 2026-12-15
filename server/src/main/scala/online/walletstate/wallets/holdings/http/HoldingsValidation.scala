package online.walletstate.wallets.holdings.http

import online.walletstate.common.validation.{Constraint, Rule, Validator}

import online.walletstate.wallets.api.{AccountId, EntryDescription, EntryId}
import online.walletstate.wallets.entries.domain.PositiveAmount
import online.walletstate.wallets.holdings.domain.*
import online.walletstate.wallets.instruments.domain.{TaxAmount, WithheldTax}
import online.walletstate.wallets.instruments.http.WithheldTaxValidation
import zio.prelude.Validation

import java.time.LocalDate
import scala.util.Try
object HoldingsValidation {

  val MaxPayouts: Int = 50

  private val Date = Rule.Pattern("date")

  private val date: Constraint[String, LocalDate] = new Constraint[String, LocalDate] {
    val rules: List[Rule] = List(Date)

    def validate(raw: String): Validation[Rule, LocalDate] =
      Try(LocalDate.parse(raw.trim)).fold(_ => Validation.fail(Date), Validation.succeed(_))
  }

  private val accountId: Constraint[String, AccountId] = new Constraint[String, AccountId] {
    val rules: List[Rule] = List(Rule.Pattern("id"))

    def validate(raw: String): Validation[Rule, AccountId] =
      AccountId.parse(raw.trim).fold(_ => Validation.fail(Rule.Pattern("id")), Validation.succeed(_))
  }

  private def pass[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  private val taxes: Validator[HoldingSettingsBody, List[WithheldTax]] =
    WithheldTaxValidation.list("taxes", (b: HoldingSettingsBody) => b.taxes)

  private val rule: Validator[PayoutRuleBody, PayoutRule] =
    Validator(
      pass[PayoutRuleBody, AccountId](_.account),
      pass[PayoutRuleBody, AccountId](_.payoutAccount)
    )(PayoutRule.apply)

  // At most `MaxPayouts` rules, none for an account twice.
  private val payouts: Validator[HoldingSettingsBody, List[PayoutRule]] =
    Validator(
      Validator.field("payouts", (b: HoldingSettingsBody) => b.payouts, Constraint.size[PayoutRuleBody](maxLength = MaxPayouts)),
      Validator.each("payouts", (b: HoldingSettingsBody) => b.payouts, rule),
      Validator.unique("payouts", (b: HoldingSettingsBody) => b.payouts, (r: PayoutRuleBody) => r.account, ".account")
    )((_, rules, _) => rules)

  val settings: Validator[HoldingSettingsBody, HoldingSettingsData] =
    Validator(
      payouts,
      pass[HoldingSettingsBody, AccountId](_.incomeAccount),
      taxes
    )(HoldingSettingsData.apply)

  private val reinvest: Validator[PaymentBody, Option[ReinvestData]] =
    Validator.nestedOption(
      "reinvest",
      (b: PaymentBody) => b.reinvest,
      Validator(
        Validator.field("units", (r: ReinvestBody) => r.units, PositiveAmount.constraint),
        Validator.field("cost", (r: ReinvestBody) => r.cost, Constraint.optional(PositiveAmount.constraint)),
        pass[ReinvestBody, AccountId](_.account)
      )(ReinvestData.apply)
    )

  // A blank description is no description.
  private def description[B](get: B => Option[String]): Validator[B, Option[EntryDescription]] =
    Validator.field("description", (b: B) => get(b).map(_.trim).filter(_.nonEmpty), Constraint.optional(EntryDescription.constraint))

  private def gross[B](get: B => Option[String]): Validator[B, Option[PositiveAmount]] =
    Validator.field("gross", get, Constraint.optional(PositiveAmount.constraint))

  // Absent taxes stay absent, present ones are each valid.
  private def taxAmounts[B](get: B => Option[List[String]]): Validator[B, Option[List[TaxAmount]]] =
    Validator(
      Validator.eachValue("taxes", (b: B) => get(b).getOrElse(Nil), TaxAmount.constraint),
      pass[B, Boolean](b => get(b).isDefined)
    )((list, present) => Option.when(present)(list))

  private def key[B](dateOf: B => String, typeOf: B => String, accountOf: B => AccountId): Validator[B, PartKey] =
    Validator(
      Validator.field("date", dateOf, date),
      Validator.field("type", typeOf, PaymentType.constraint),
      pass[B, AccountId](accountOf)
    )(PartKey.apply)

  private def amounts[B](
      grossOf: B => Option[String],
      taxesOf: B => Option[List[String]]
  ): Validator[B, (Option[PositiveAmount], Option[List[TaxAmount]])] =
    Validator(gross(grossOf), taxAmounts(taxesOf))((g, ts) => (g, ts))

  val payment: Validator[PaymentBody, PaymentData] =
    Validator(
      key[PaymentBody](_.date, _.`type`, _.account),
      amounts[PaymentBody](_.gross, _.taxes),
      reinvest,
      description[PaymentBody](_.description)
    ) { case (k, (g, ts), re, desc) => PaymentData(k, g, ts, re, desc) }

  val link: Validator[LinkBody, LinkData] =
    Validator(
      key[LinkBody](_.date, _.`type`, _.account),
      Validator(pass[LinkBody, EntryId](_.entry), pass[LinkBody, Int](_.version))((e, v) => (e, v)),
      amounts[LinkBody](_.gross, _.taxes),
      description[LinkBody](_.description)
    ) { case (k, (e, v), (g, ts), desc) => LinkData(k, e, v, g, ts, desc) }

  val partKey: Validator[PartKeyBody, PartKey] = key[PartKeyBody](_.date, _.`type`, _.account)

  val candidates: Validator[CandidatesQuery, CandidatesFilter] =
    Validator(
      Validator.field("date", (q: CandidatesQuery) => q.date, date),
      Validator.field("type", (q: CandidatesQuery) => q.`type`, PaymentType.constraint),
      Validator.field("account", (q: CandidatesQuery) => q.account, accountId),
      Validator.field("q", (q: CandidatesQuery) => q.q, Constraint.optional(Constraint.text(maxLength = 200)))
    )((d, t, a, q) => CandidatesFilter(PartKey(d, t, a), q))
}
