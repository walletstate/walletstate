package online.walletstate.wallets.holdings.db

import online.walletstate.common.ids.WalletId

import online.walletstate.wallets.api.{AccountId, AssetId, EntryId}
import online.walletstate.wallets.entries.domain.Total
import online.walletstate.wallets.holdings.domain.*
import online.walletstate.wallets.instruments.domain.{TaxName, TaxRate, WithheldTax}
import online.walletstate.wallets.api.SubjectId

import java.time.{Instant, LocalDate}

/** The `holding_settings` row: the settings without their taxes, which live in their own table. */
final case class HoldingSettingsRow(
    walletId: WalletId,
    subjectId: SubjectId,
    assetId: AssetId,
    incomeAccountId: AccountId,
    updatedAt: Instant
) {
  def toSettings(taxes: List[HoldingTaxRow], payouts: List[HoldingPayoutRow]): HoldingSettings =
    HoldingSettings(
      subjectId,
      assetId,
      payouts.sortBy(_.accountId.toLong).map(p => PayoutRule(p.accountId, p.payoutAccountId)),
      incomeAccountId,
      taxes.sortBy(_.idx).map(t => WithheldTax(t.name, t.rate, t.taxAccountId)),
      updatedAt
    )
}

/** The `holding_payouts` row: a payout rule of the subject's holding. */
final case class HoldingPayoutRow(walletId: WalletId, subjectId: SubjectId, accountId: AccountId, payoutAccountId: AccountId)

/** The `holding_taxes` row. */
final case class HoldingTaxRow(walletId: WalletId, subjectId: SubjectId, idx: Int, name: TaxName, rate: TaxRate, taxAccountId: AccountId)

/**
 * The `holding_payments` row: a closed part of the payment of `type` on `payDate` for the units on `accountId`. A skipped part has neither a payout
 * account nor an entry; a linked one keeps the version its entry had before linking.
 */
final case class HoldingPaymentRow(
    walletId: WalletId,
    subjectId: SubjectId,
    payDate: LocalDate,
    `type`: PaymentType,
    accountId: AccountId,
    status: PartStatus,
    units: Total,
    payoutAccountId: Option[AccountId],
    entryId: Option[EntryId],
    linkedVersion: Option[Int]
) {
  def key: PartKey = PartKey(payDate, `type`, accountId)
}

/** Settings with their taxes and payout rules, assembled from the queries. */
final case class SettingsRows(settings: HoldingSettingsRow, taxes: List[HoldingTaxRow], payouts: List[HoldingPayoutRow]) {
  def toSettings: HoldingSettings = settings.toSettings(taxes, payouts)
}

object SettingsRows {
  def of(wallet: WalletId, s: HoldingSettings): SettingsRows =
    SettingsRows(
      HoldingSettingsRow(wallet, s.subject, s.asset, s.incomeAccount, s.updatedAt),
      s.taxes.zipWithIndex.map((t, i) => HoldingTaxRow(wallet, s.subject, i, t.name, t.rate, t.account)),
      s.payouts.map(p => HoldingPayoutRow(wallet, s.subject, p.account, p.payoutAccount))
    )
}
