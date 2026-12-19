package online.walletstate.wallets.deposits.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.{Constraint, Rule}
import online.walletstate.common.values.{DecimalCompanion, EnumCompanion}

import online.walletstate.wallets.api.{AccountId, AssetId, EntryDescription}
import online.walletstate.wallets.entries.domain.{PositiveAmount, Total}
import online.walletstate.wallets.instruments.domain.{Percent, TaxAmount, WithheldTax}
import online.walletstate.wallets.api.SubjectId
import online.walletstate.wallets.subjects.domain.{SubjectView}
import zio.schema.{DeriveSchema, Schema}

import java.time.{Instant, LocalDate}
enum TermUnit {
  case Day, Month
}

object TermUnit extends EnumCompanion[TermUnit] {
  given Schema[TermUnit] = DeriveSchema.gen[TermUnit]
}

enum DayCount {
  case Actual365, ActualActual
}

object DayCount extends EnumCompanion[DayCount] {
  given Schema[DayCount] = DeriveSchema.gen[DayCount]
}

enum InterestPeriod {
  case Monthly, Quarterly, AtMaturity
}

object InterestPeriod extends EnumCompanion[InterestPeriod] {
  given Schema[InterestPeriod] = DeriveSchema.gen[InterestPeriod]
}

enum InterestTo {
  case Capitalize, Payout
}

object InterestTo extends EnumCompanion[InterestTo] {
  given Schema[InterestTo] = DeriveSchema.gen[InterestTo]
}

/** An annual rate in percent, from 0 to 1000; JSON string. */
opaque type Rate = BigDecimal

object Rate extends DecimalCompanion[Rate](None, _ => true) {
  override val constraint: Constraint[String, Rate] =
    Percent.constraint(Rule.Min(0), _.signum >= 0, Rule.Max(1000), _ <= 1000)(unchecked)

  given Example[Rate] = Example.of(BigDecimal("14"))
}

final case class Term(count: Int, unit: TermUnit)

object Term {
  val MaxDays: Int   = 3660
  val MaxMonths: Int = 120

  def maxCount(unit: TermUnit): Int = unit match {
    case TermUnit.Day   => MaxDays
    case TermUnit.Month => MaxMonths
  }

  def end(start: LocalDate, term: Term): LocalDate = term.unit match {
    case TermUnit.Day   => start.plusDays(term.count.toLong)
    case TermUnit.Month => start.plusMonths(term.count.toLong)
  }

  given Schema[Term] = DeriveSchema.gen[Term]
}

/** A rate effective from a date. */
final case class RateStep(from: LocalDate, rate: Rate)

object RateStep {
  given Schema[RateStep] = DeriveSchema.gen[RateStep]
}

/** A terms body that passed validation; `rates` are ordered by date. */
final case class DepositTermsData(
    asset: AssetId,
    openedOn: LocalDate,
    term: Option[Term],
    autoRenew: Boolean,
    rates: List[RateStep],
    dayCount: DayCount,
    interestPeriod: InterestPeriod,
    interestTo: InterestTo,
    payoutAccount: Option[AccountId],
    incomeAccount: AccountId,
    taxes: List[WithheldTax]
)

/** The terms of a deposit subject; `account` is the subject's link, the deposit account. */
final case class DepositTerms(
    subject: SubjectId,
    account: AccountId,
    asset: AssetId,
    openedOn: LocalDate,
    term: Option[Term],
    autoRenew: Boolean,
    rates: List[RateStep],
    dayCount: DayCount,
    interestPeriod: InterestPeriod,
    interestTo: InterestTo,
    payoutAccount: Option[AccountId],
    incomeAccount: AccountId,
    taxes: List[WithheldTax],
    updatedAt: Instant
) {

  /** The rate effective on `day`. */
  def rateOn(day: LocalDate): Option[Rate] = rates.takeWhile(!_.from.isAfter(day)).lastOption.map(_.rate)

  /** The account that receives the net interest. */
  def target: AccountId = payoutAccount.filter(_ => interestTo == InterestTo.Payout).getOrElse(account)
}

object DepositTerms {
  val MaxRates: Int = 100

  def make(subject: SubjectId, account: AccountId, data: DepositTermsData, now: Instant): DepositTerms =
    DepositTerms(
      subject,
      account,
      data.asset,
      data.openedOn,
      data.term,
      data.autoRenew,
      data.rates.sortBy(_.from),
      data.dayCount,
      data.interestPeriod,
      data.interestTo,
      data.payoutAccount,
      data.incomeAccount,
      data.taxes,
      now
    )

  given Schema[DepositTerms] = DeriveSchema.gen[DepositTerms]
}

/** The first unrecorded period of a deposit; `net` is empty while no rate covers it. */
final case class NextAccrual(to: LocalDate, net: Option[Total])

object NextAccrual {
  given Schema[NextAccrual] = DeriveSchema.gen[NextAccrual]
}

final case class DepositOverview(
    subject: SubjectView,
    terms: DepositTerms,
    currentRate: Option[Rate],
    termStart: LocalDate,
    nextMaturity: Option[LocalDate],
    matured: Boolean,
    nextAccrual: Option[NextAccrual],
    due: List[SchedulePeriod]
)

object DepositOverview {
  given Schema[DepositOverview] = DeriveSchema.gen[DepositOverview]
}

/** A record-accrual body that passed validation; absent amounts are the computed ones. */
final case class AccrualData(to: LocalDate, gross: Option[PositiveAmount], taxes: Option[List[TaxAmount]], description: Option[EntryDescription])
