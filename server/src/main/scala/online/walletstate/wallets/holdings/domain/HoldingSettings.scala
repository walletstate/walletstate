package online.walletstate.wallets.holdings.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.values.EnumCompanion
import online.walletstate.wallets.accounts.domain.Account
import online.walletstate.wallets.api.{AccountId, AccountType, AssetId, EntryDescription, EntryId, Frequency}
import online.walletstate.wallets.entries.domain.{PositiveAmount, Total}
import online.walletstate.wallets.instruments.domain.{TaxAmount, WithheldTax}
import online.walletstate.wallets.api.SubjectId
import online.walletstate.wallets.subjects.domain.{SubjectKind, SubjectView}
import zio.schema.{DeriveSchema, Schema}

import java.time.{Instant, LocalDate}
enum PaymentType {
  case Coupon, Redemption, Distribution, Dividend
}

object PaymentType extends EnumCompanion[PaymentType] {
  given Schema[PaymentType]  = DeriveSchema.gen[PaymentType]
  given Example[PaymentType] = Example.of(PaymentType.Coupon)
}

enum PaymentStatus {
  case Closed, Due, Upcoming
}

object PaymentStatus extends EnumCompanion[PaymentStatus] {
  given Schema[PaymentStatus] = DeriveSchema.gen[PaymentStatus]
}

/** `Recorded`, `Linked` and `Skipped` parts are closed; the others are open. */
enum PartStatus {
  case Recorded, Linked, Skipped, Due, Upcoming

  def closed: Boolean = ordinal <= PartStatus.Skipped.ordinal
}

object PartStatus extends EnumCompanion[PartStatus] {
  given Schema[PartStatus]  = DeriveSchema.gen[PartStatus]
  given Example[PartStatus] = Example.of(PartStatus.Recorded)
}

/** The units held on `account` are paid to `payoutAccount`. */
final case class PayoutRule(account: AccountId, payoutAccount: AccountId)

object PayoutRule {
  given Schema[PayoutRule] = DeriveSchema.gen[PayoutRule]
}

/** A settings body that passed validation. */
final case class HoldingSettingsData(payouts: List[PayoutRule], incomeAccount: AccountId, taxes: List[WithheldTax])

/** The payout settings of a subject holding a security; `asset` is the subject's link. */
final case class HoldingSettings(
    subject: SubjectId,
    asset: AssetId,
    payouts: List[PayoutRule],
    incomeAccount: AccountId,
    taxes: List[WithheldTax],
    updatedAt: Instant
) {

  /**
   * Where the money for the units held on `account` goes: its rule's payout account, otherwise the account itself when it is an active non-system
   * `Asset` account accepting the payment asset (any asset while that is unknown).
   */
  def payoutOf(account: AccountId, known: Map[AccountId, Account], paymentAsset: Option[AssetId]): Option[AccountId] =
    payouts.find(_.account == account).map(_.payoutAccount).orElse(
      known.get(account).filter(a => a.isActive && !a.isSystem && a.`type` == AccountType.Asset && HoldingSettings.accepts(a, paymentAsset)).map(_.id)
    )
}

object HoldingSettings {
  def make(subject: SubjectId, asset: AssetId, data: HoldingSettingsData, now: Instant): HoldingSettings =
    HoldingSettings(subject, asset, data.payouts, data.incomeAccount, data.taxes, now)

  /** Whether the account takes the asset; any asset when it is not known. */
  def accepts(account: Account, asset: Option[AssetId]): Boolean =
    account.supportedAssets.isEmpty || asset.forall(account.supportedAssets.contains)

  given Schema[HoldingSettings] = DeriveSchema.gen[HoldingSettings]
}

/** What a payment of a security pays per unit; `taxable` ones are posted as income with the holding's taxes. */
final case class PaymentPerUnit(
    date: LocalDate,
    `type`: PaymentType,
    asset: AssetId,
    perUnit: Total,
    taxable: Boolean,
    recordDate: Option[LocalDate] = None,
    forecast: Boolean = false
)

/** The bond a holding is, as the holdings overview shows it. */
final case class BondSummary(faceValue: Total, faceAsset: AssetId, maturesOn: LocalDate)

object BondSummary {
  given Schema[BondSummary] = DeriveSchema.gen[BondSummary]
}

/** The distributions of a fund or a stock as the holdings overview shows them: the frequency and the last announced payment. */
final case class DistributionsSummary(frequency: Frequency, date: LocalDate, perUnit: Total, asset: AssetId)

object DistributionsSummary {
  given Schema[DistributionsSummary] = DeriveSchema.gen[DistributionsSummary]
}

/**
 * The payments a security makes per unit; empty while its terms are not known. `forecast` gives the projected payments after today, which are never
 * part of `payments`.
 */
final case class SecurityPayments(
    bond: Option[BondSummary],
    payments: List[PaymentPerUnit],
    distributions: Option[DistributionsSummary] = None,
    forecast: LocalDate => List[PaymentPerUnit] = _ => Nil
) {

  /** What the payments are paid in, when known. */
  def paymentAsset: Option[AssetId] = bond.map(_.faceAsset).orElse(distributions.map(_.asset)).orElse(payments.lastOption.map(_.asset))

  def paymentOf(key: PartKey): Option[PaymentPerUnit] = payments.find(p => p.date == key.date && p.`type` == key.`type`)
}

/**
 * The part of a payment for the units held on one account; `payoutAccount` is empty when the account cannot receive the payment (and for a skipped
 * part).
 */
final case class PaymentPart(
    account: AccountId,
    units: Total,
    gross: Total,
    taxes: List[Total],
    net: Total,
    payoutAccount: Option[AccountId],
    status: PartStatus,
    entry: Option[EntryId],
    reinvested: Option[Total]
)

object PaymentPart {
  given Schema[PaymentPart] = DeriveSchema.gen[PaymentPart]
}

/**
 * One payment of a holding, split into parts per holding account; `perUnit` is empty when the security no longer has the payment of a closed part.
 * `units`, `gross`, `taxes` and `net` sum the parts that are not skipped.
 */
final case class HoldingPayment(
    date: LocalDate,
    recordDate: Option[LocalDate],
    `type`: PaymentType,
    asset: AssetId,
    perUnit: Option[Total],
    parts: List[PaymentPart],
    units: Total,
    gross: Total,
    taxes: List[Total],
    net: Total,
    status: PaymentStatus,
    forecast: Boolean
)

object HoldingPayment {
  given Schema[HoldingPayment] = DeriveSchema.gen[HoldingPayment]
}

final case class HoldingScheduleView(units: Total, payments: List[HoldingPayment])

object HoldingScheduleView {
  given Schema[HoldingScheduleView] = DeriveSchema.gen[HoldingScheduleView]
}

final case class NextPayment(date: LocalDate, `type`: PaymentType, net: Total, forecast: Boolean)

object NextPayment {
  given Schema[NextPayment] = DeriveSchema.gen[NextPayment]
}

final case class HoldingOverview(
    subject: SubjectView,
    kind: SubjectKind,
    settings: HoldingSettings,
    units: Total,
    bond: Option[BondSummary],
    distributions: Option[DistributionsSummary],
    nextPayment: Option[NextPayment],
    due: List[HoldingPayment]
)

object HoldingOverview {
  given Schema[HoldingOverview] = DeriveSchema.gen[HoldingOverview]
}

/** Units bought with a payment: `cost` defaults to the net; `account` receives the units. */
final case class ReinvestData(units: PositiveAmount, cost: Option[PositiveAmount], account: AccountId)

/** The part of a payment: the payment's date and type and the holding account. */
final case class PartKey(date: LocalDate, `type`: PaymentType, account: AccountId)

/** A record-payment body that passed validation; absent amounts are the computed ones. */
final case class PaymentData(
    key: PartKey,
    gross: Option[PositiveAmount],
    taxes: Option[List[TaxAmount]],
    reinvest: Option[ReinvestData],
    description: Option[EntryDescription]
)

/** A link body that passed validation; absent amounts are derived from the entry's inflow. */
final case class LinkData(
    key: PartKey,
    entry: EntryId,
    version: Int,
    gross: Option[PositiveAmount],
    taxes: Option[List[TaxAmount]],
    description: Option[EntryDescription]
)

/** An entry that can close a part: its inflow to the payout account and the accounts of its other postings. */
final case class LinkCandidate(
    entry: EntryId,
    version: Int,
    datetime: Instant,
    description: Option[EntryDescription],
    inflow: Total,
    accounts: List[AccountId]
)

object LinkCandidate {
  given Schema[LinkCandidate] = DeriveSchema.gen[LinkCandidate]
}
