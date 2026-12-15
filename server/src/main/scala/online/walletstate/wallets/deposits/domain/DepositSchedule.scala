package online.walletstate.wallets.deposits.domain

import online.walletstate.common.values.EnumCompanion

import online.walletstate.wallets.api.{AccountId, EntryId}
import online.walletstate.wallets.entries.domain.{DailyBalance, Entry, Total}
import online.walletstate.wallets.instruments.domain.WithheldTax
import zio.schema.{DeriveSchema, Schema}

import java.math.{BigDecimal as JBigDecimal, RoundingMode}
import java.time.temporal.ChronoUnit
import java.time.{LocalDate, Year}
enum PeriodStatus {
  case Recorded, Due, Upcoming
}

object PeriodStatus extends EnumCompanion[PeriodStatus] {
  given Schema[PeriodStatus] = DeriveSchema.gen[PeriodStatus]
}

/** One interest credit; the amounts are empty while no rate covers the period. */
final case class SchedulePeriod(
    from: LocalDate,
    to: LocalDate,
    termStart: LocalDate,
    status: PeriodStatus,
    gross: Option[Total],
    taxes: Option[List[Total]],
    net: Option[Total],
    entry: Option[EntryId]
)

object SchedulePeriod {
  given Schema[SchedulePeriod] = DeriveSchema.gen[SchedulePeriod]
}

/** A period before its amounts: `from` inclusive, `to` exclusive for interest, the credit date. */
final case class RawPeriod(from: LocalDate, to: LocalDate, termStart: LocalDate)

/** The amounts of a recorded period as its entry holds them. */
final case class RecordedAmounts(entry: EntryId, gross: JBigDecimal, taxes: List[JBigDecimal], net: JBigDecimal)

final case class TermPosition(termStart: LocalDate, nextMaturity: Option[LocalDate], matured: Boolean)

/** The accrual schedule of a deposit; pure. */
object DepositSchedule {

  val MaxPeriods: Int     = 600
  val DefaultScale: Int   = 2
  val DefaultMonths: Long = 12L
  private val Basis365    = JBigDecimal.valueOf(365)
  private val Basis366    = JBigDecimal.valueOf(366)
  private val Denominator = JBigDecimal.valueOf(100L * 365L * 366L)

  /** The credit periods, endless for an open-ended or renewing deposit. */
  def periods(terms: DepositTerms): Iterator[RawPeriod] = {
    val spans: Iterator[(LocalDate, Option[LocalDate])] = terms.term match {
      case None       => Iterator.single((terms.openedOn, None))
      case Some(term) =>
        val starts = if (terms.autoRenew) Iterator.iterate(terms.openedOn)(Term.end(_, term)) else Iterator.single(terms.openedOn)
        starts.map(s => (s, Some(Term.end(s, term))))
    }
    spans.flatMap((start, end) => creditPeriods(start, end, terms.interestPeriod))
  }

  private def creditPeriods(start: LocalDate, end: Option[LocalDate], period: InterestPeriod): Iterator[RawPeriod] = {
    val step = period match {
      case InterestPeriod.Monthly    => 1L
      case InterestPeriod.Quarterly  => 3L
      case InterestPeriod.AtMaturity => 0L
    }
    val ends: Iterator[LocalDate] = (step, end) match {
      case (0L, Some(e)) => Iterator.single(e)
      case (0L, None)    => Iterator.empty
      case (_, None)     => Iterator.from(1).map(n => start.plusMonths(n * step))
      case (_, Some(e))  => Iterator.from(1).map(n => start.plusMonths(n * step)).takeWhile(_.isBefore(e)) ++ Iterator.single(e)
    }
    var previous = start
    ends.map { to =>
      val period = RawPeriod(previous, to, start)
      previous = to
      period
    }
  }

  /** The periods that end on or before `until`, at most `MaxPeriods`. */
  def through(terms: DepositTerms, until: LocalDate): List[RawPeriod] =
    periods(terms).takeWhile(!_.to.isAfter(until)).take(MaxPeriods).toList

  /** Every period that ended by `today` and the first one after, at most `MaxPeriods`. */
  def horizon(terms: DepositTerms, today: LocalDate): List[RawPeriod] = {
    val (past, rest) = periods(terms).take(MaxPeriods).span(!_.to.isAfter(today))
    (past.toList ++ rest.take(1).toList).take(MaxPeriods)
  }

  /** The end of a fixed non-renewing deposit's only term; otherwise a year ahead. */
  def defaultUntil(terms: DepositTerms, today: LocalDate): LocalDate =
    terms.term match {
      case Some(term) if !terms.autoRenew => Term.end(terms.openedOn, term)
      case _                              => today.plusMonths(DefaultMonths)
    }

  /**
   * The term `today` falls in, a maturity day included: a renewing deposit's current one, a fixed one's only term (matured once `today` is past its
   * end).
   */
  def position(terms: DepositTerms, today: LocalDate): TermPosition =
    terms.term match {
      case None       => TermPosition(terms.openedOn, None, matured = false)
      case Some(term) =>
        if (!terms.autoRenew) {
          val end     = Term.end(terms.openedOn, term)
          val matured = today.isAfter(end)
          TermPosition(terms.openedOn, Option.when(!matured)(end), matured)
        } else {
          val (start, end) = Iterator
            .iterate(terms.openedOn)(Term.end(_, term))
            .map(s => (s, Term.end(s, term)))
            .find((_, e) => !today.isAfter(e))
            .get
          TermPosition(start, Some(end), matured = false)
        }
    }

  /** The amounts of an entry that recorded a period: the income, the postings of the target account and of each tax account. */
  def recordedAmounts(terms: DepositTerms, entry: Entry): RecordedAmounts = {
    val postings = entry.postings.filter(_.asset == terms.asset).zipWithIndex

    def sumOn(account: AccountId): JBigDecimal =
      postings.filter(_._1.account == account).map(_._1.amount.value.bigDecimal).foldLeft(JBigDecimal.ZERO)(_.add(_))

    val (taxes, _) = terms.taxes.foldLeft((List.empty[JBigDecimal], Set.empty[Int])) { case ((found, used), tax) =>
      postings.find((p, i) => p.account == tax.account && !used.contains(i)) match {
        case Some((p, i)) => (found :+ p.amount.value.bigDecimal, used + i)
        case None         => (found :+ JBigDecimal.ZERO, used)
      }
    }
    RecordedAmounts(entry.id, sumOn(terms.incomeAccount).negate, taxes, sumOn(terms.target))
  }

  /** The taxes of a gross amount, each rounded half-up to `scale`. */
  def taxesOf(terms: DepositTerms, gross: JBigDecimal, scale: Int): List[JBigDecimal] =
    WithheldTax.of(terms.taxes, gross, scale)

  def netOf(gross: JBigDecimal, taxes: List[JBigDecimal]): JBigDecimal = WithheldTax.netOf(gross, taxes)

  /**
   * The schedule of `raw` periods. Recorded periods take the amounts of their entry; the others are computed from the ledger balance (`balances`, the
   * balance at the end of each day it changed) up to `today` and today's balance after it, plus, when interest is capitalized, the net of every
   * earlier unrecorded period.
   */
  def build(
      terms: DepositTerms,
      scale: Int,
      balances: List[DailyBalance],
      recorded: Map[LocalDate, RecordedAmounts],
      today: LocalDate,
      raw: List[RawPeriod]
  ): List[SchedulePeriod] = {
    val ledger     = balances.toVector
    val (built, _) = raw.foldLeft((List.empty[SchedulePeriod], JBigDecimal.ZERO)) { case ((acc, projected), p) =>
      recorded.get(p.to) match {
        case Some(r) =>
          val period = SchedulePeriod(
            p.from,
            p.to,
            p.termStart,
            PeriodStatus.Recorded,
            Some(total(r.gross)),
            Some(r.taxes.map(total)),
            Some(total(r.net)),
            Some(r.entry)
          )
          (period :: acc, projected)
        case None =>
          val status   = if (p.to.isAfter(today)) PeriodStatus.Upcoming else PeriodStatus.Due
          val computed = grossOf(terms, scale, ledger, today, p, projected)
          val taxes    = computed.map(taxesOf(terms, _, scale))
          val net      = computed.zip(taxes).map((g, t) => netOf(g, t))
          val period   = SchedulePeriod(p.from, p.to, p.termStart, status, computed.map(total), taxes.map(_.map(total)), net.map(total), None)
          val next     = if (terms.interestTo == InterestTo.Capitalize) net.fold(projected)(projected.add) else projected
          (period :: acc, next)
      }
    }
    built.reverse
  }

  private def total(value: JBigDecimal): Total = Total.unchecked(BigDecimal(value))

  private def covered(terms: DepositTerms, day: LocalDate): Boolean = terms.rates.headOption.exists(!_.from.isAfter(day))

  // Interest of the period by constant runs between the days the balance, the rate or the year basis can change, rounded once.
  private def grossOf(
      terms: DepositTerms,
      scale: Int,
      ledger: Vector[DailyBalance],
      today: LocalDate,
      p: RawPeriod,
      projected: JBigDecimal
  ): Option[JBigDecimal] =
    Option.when(covered(terms, p.from)) {
      val yearStarts =
        if (terms.dayCount == DayCount.ActualActual) (p.from.getYear + 1 to p.to.getYear).map(LocalDate.of(_, 1, 1)).toList else Nil
      val points = (ledger.map(_.day).filter(!_.isAfter(today)).toList ++ terms.rates.map(_.from) ++ List(today.plusDays(1)) ++ yearStarts)
        .filter(d => d.isAfter(p.from) && d.isBefore(p.to))
        .distinct
        .sorted
      val bounds       = p.from :: points ::: List(p.to)
      val (n365, n366) = bounds.zip(bounds.tail).foldLeft((JBigDecimal.ZERO, JBigDecimal.ZERO)) { case ((a365, a366), (a, b)) =>
        val days    = JBigDecimal.valueOf(ChronoUnit.DAYS.between(a, b))
        val balance = ledgerAt(ledger, if (a.isAfter(today)) today else a).add(projected)
        val rate    = terms.rateOn(a).map(_.value.bigDecimal).getOrElse(JBigDecimal.ZERO)
        val part    = balance.multiply(rate).multiply(days)
        if (terms.dayCount == DayCount.ActualActual && Year.isLeap(a.getYear.toLong)) (a365, a366.add(part)) else (a365.add(part), a366)
      }
      n365.multiply(Basis366).add(n366.multiply(Basis365)).divide(Denominator, scale, RoundingMode.HALF_UP)
    }

  private def ledgerAt(ledger: Vector[DailyBalance], day: LocalDate): JBigDecimal =
    ledger.takeWhile(!_.day.isAfter(day)).lastOption.map(_.balance.value.bigDecimal).getOrElse(JBigDecimal.ZERO)
}
