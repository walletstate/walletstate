package online.walletstate.wallets.holdings.http

import online.walletstate.common.validation.{Constraint, Validator}

import online.walletstate.wallets.api.{AccountId, ApiDates, EntryDescription, EntryId}
import online.walletstate.wallets.entries.domain.PositiveAmount
import online.walletstate.wallets.holdings.domain.*
import online.walletstate.wallets.instruments.domain.{TaxAmount, WithheldTax}
import online.walletstate.wallets.instruments.http.WithheldTaxValidation

import java.time.LocalDate

object HoldingsValidation {

  val MaxPayouts: Int = 50

  private val date = ApiDates.constraint

  private val taxes: Validator[HoldingSettingsBody, List[WithheldTax]] =
    WithheldTaxValidation.list("taxes", (b: HoldingSettingsBody) => b.taxes)

  private val rule: Validator[PayoutRuleBody, PayoutRule] =
    Validator(
      Validator.pass[PayoutRuleBody, AccountId](_.account),
      Validator.pass[PayoutRuleBody, AccountId](_.payoutAccount)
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
      Validator.pass[HoldingSettingsBody, AccountId](_.incomeAccount),
      taxes
    )(HoldingSettingsData.apply)

  private val reinvest: Validator[PaymentBody, Option[ReinvestData]] =
    Validator.nestedOption(
      "reinvest",
      (b: PaymentBody) => b.reinvest,
      Validator(
        Validator.field("units", (r: ReinvestBody) => r.units, PositiveAmount.constraint),
        Validator.field("cost", (r: ReinvestBody) => r.cost, Constraint.optional(PositiveAmount.constraint)),
        Validator.pass[ReinvestBody, AccountId](_.account)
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
      Validator.pass[B, Boolean](b => get(b).isDefined)
    )((list, present) => Option.when(present)(list))

  private def key[B](dateOf: B => String, typeOf: B => String, accountOf: B => AccountId): Validator[B, PartKey] =
    Validator(
      Validator.field("date", dateOf, date),
      Validator.field("type", typeOf, PaymentType.constraint),
      Validator.pass[B, AccountId](accountOf)
    )(PartKey.apply)

  val payment: Validator[PaymentBody, PaymentData] =
    Validator(
      key[PaymentBody](_.date, _.`type`, _.account),
      gross[PaymentBody](_.gross),
      taxAmounts[PaymentBody](_.taxes),
      reinvest,
      description[PaymentBody](_.description)
    )(PaymentData.apply)

  val link: Validator[LinkBody, LinkData] =
    Validator(
      key[LinkBody](_.date, _.`type`, _.account),
      Validator.pass[LinkBody, EntryId](_.entry),
      Validator.pass[LinkBody, Int](_.version),
      gross[LinkBody](_.gross),
      taxAmounts[LinkBody](_.taxes),
      description[LinkBody](_.description)
    )(LinkData.apply)

  val partKey: Validator[PartKeyBody, PartKey] = key[PartKeyBody](_.date, _.`type`, _.account)

  val candidates: Validator[CandidatesQuery, CandidatesFilter] =
    Validator(
      Validator.field("date", (q: CandidatesQuery) => q.date, date),
      Validator.field("type", (q: CandidatesQuery) => q.`type`, PaymentType.constraint),
      Validator.field("account", (q: CandidatesQuery) => q.account, AccountId.constraint),
      Validator.field("q", (q: CandidatesQuery) => q.q, Constraint.optional(Constraint.text(maxLength = 200)))
    )((d, t, a, q) => CandidatesFilter(PartKey(d, t, a), q))
}
