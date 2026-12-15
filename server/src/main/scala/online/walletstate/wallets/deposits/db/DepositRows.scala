package online.walletstate.wallets.deposits.db

import online.walletstate.common.ids.WalletId

import online.walletstate.wallets.api.{AccountId, AssetId, EntryId}
import online.walletstate.wallets.deposits.domain.*
import online.walletstate.wallets.instruments.domain.{TaxName, TaxRate, WithheldTax}
import online.walletstate.wallets.subjects.domain.SubjectId

import java.time.{Instant, LocalDate}

/** The `deposit_terms` row: the terms without their rates and taxes, which live in their own tables. */
final case class DepositTermsRow(
    walletId: WalletId,
    subjectId: SubjectId,
    accountId: AccountId,
    assetId: AssetId,
    openedOn: LocalDate,
    termCount: Option[Int],
    termUnit: Option[TermUnit],
    autoRenew: Boolean,
    dayCount: DayCount,
    interestPeriod: InterestPeriod,
    interestTo: InterestTo,
    payoutAccountId: Option[AccountId],
    incomeAccountId: AccountId,
    updatedAt: Instant
) {
  def toTerms(rates: List[DepositRate], taxes: List[DepositTaxRow]): DepositTerms =
    DepositTerms(
      subjectId,
      accountId,
      assetId,
      openedOn,
      for { c <- termCount; u <- termUnit } yield Term(c, u),
      autoRenew,
      rates.sortBy(_.fromDate).map(r => RateStep(r.fromDate, r.rate)),
      dayCount,
      interestPeriod,
      interestTo,
      payoutAccountId,
      incomeAccountId,
      taxes.sortBy(_.idx).map(t => WithheldTax(t.name, t.rate, t.taxAccountId)),
      updatedAt
    )
}

object DepositTermsRow {
  def of(wallet: WalletId, t: DepositTerms): DepositTermsRow =
    DepositTermsRow(
      wallet,
      t.subject,
      t.account,
      t.asset,
      t.openedOn,
      t.term.map(_.count),
      t.term.map(_.unit),
      t.autoRenew,
      t.dayCount,
      t.interestPeriod,
      t.interestTo,
      t.payoutAccount,
      t.incomeAccount,
      t.updatedAt
    )
}

/** The `deposit_rates` row. */
final case class DepositRate(walletId: WalletId, subjectId: SubjectId, fromDate: LocalDate, rate: Rate)

/** The `deposit_taxes` row. */
final case class DepositTaxRow(walletId: WalletId, subjectId: SubjectId, idx: Int, name: TaxName, rate: TaxRate, taxAccountId: AccountId)

/** The `deposit_accruals` row: the entry that recorded the period ending on `periodTo`. */
final case class DepositAccrual(walletId: WalletId, subjectId: SubjectId, periodTo: LocalDate, entryId: EntryId)

/** Terms with the rows around them, assembled from the four queries. */
final case class TermsRows(terms: DepositTermsRow, rates: List[DepositRate], taxes: List[DepositTaxRow]) {
  def toTerms: DepositTerms = terms.toTerms(rates, taxes)
}

object TermsRows {
  def of(wallet: WalletId, t: DepositTerms): TermsRows =
    TermsRows(
      DepositTermsRow.of(wallet, t),
      t.rates.map(r => DepositRate(wallet, t.subject, r.from, r.rate)),
      t.taxes.zipWithIndex.map((x, i) => DepositTaxRow(wallet, t.subject, i, x.name, x.rate, x.account))
    )
}
