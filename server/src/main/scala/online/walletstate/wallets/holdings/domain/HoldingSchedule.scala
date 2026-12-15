package online.walletstate.wallets.holdings.domain

import online.walletstate.common.values.Tags

import online.walletstate.wallets.api.{AccountId, Amount, AssetId, EntryId, EntryKind}
import online.walletstate.wallets.entries.domain.{AccountDailyBalance, Entry, Posting, Total}
import online.walletstate.wallets.instruments.domain.WithheldTax
import online.walletstate.wallets.subjects.domain.SubjectId

import java.math.{BigDecimal as JBigDecimal, RoundingMode}
import java.time.LocalDate

/** The balance of the held asset on each account at the end of each local day it changed; the wallet's units are their sum. */
final case class UnitSteps(byAccount: Map[AccountId, Vector[(LocalDate, JBigDecimal)]]) {

  /** The balance of every account that held a non-zero amount at the end of `day`, in account order. */
  def byAccountAt(day: LocalDate): List[(AccountId, JBigDecimal)] =
    byAccount.toList
      .sortBy(_._1.toLong)
      .flatMap((account, steps) => steps.takeWhile(!_._1.isAfter(day)).lastOption.map(account -> _._2))
      .filter(_._2.signum != 0)

  def totalAt(day: LocalDate): JBigDecimal = byAccountAt(day).foldLeft(JBigDecimal.ZERO)((sum, a) => sum.add(a._2))
}

object UnitSteps {
  val Empty: UnitSteps = UnitSteps(Map.empty)

  def of(rows: List[AccountDailyBalance]): UnitSteps =
    UnitSteps(rows.groupBy(_.account).view.mapValues(_.sortBy(_.day).map(r => r.day -> r.balance.value.bigDecimal).toVector).toMap)
}

/** The amounts of a recorded payment as its entry holds them; `asset` is what the payout account received. */
final case class RecordedAmounts(
    entry: EntryId,
    asset: AssetId,
    gross: JBigDecimal,
    taxes: List[JBigDecimal],
    net: JBigDecimal,
    reinvested: JBigDecimal = JBigDecimal.ZERO
)

/** A closed part as stored: the units it was made for, its payout account and, unless it was skipped, its entry's amounts. */
final case class ClosedPart(status: PartStatus, units: JBigDecimal, payoutAccount: Option[AccountId], amounts: Option[RecordedAmounts])

/** The amounts a link takes for a part: the gross of the payment and its taxes in the order of the settings. */
final case class LinkedAmounts(gross: JBigDecimal, taxes: List[JBigDecimal])

/** What an untaxed payment needs to be posted: the units held on the part's account, the payout and the `Conversion` account. */
final case class UntaxedPayment(
    subject: SubjectId,
    `type`: PaymentType,
    heldAsset: AssetId,
    paymentAsset: AssetId,
    gross: JBigDecimal,
    payout: AccountId,
    conversion: AccountId,
    held: List[(AccountId, JBigDecimal)]
)

final case class UntaxedEntry(kind: EntryKind, postings: List[Posting])

/** The payment schedule of a holding; pure. */
object HoldingSchedule {

  val DefaultScale: Int = 2

  /** The day whose balances a payment dated `date` counts: its record date, or the day before it; today when that day is after today. */
  def dayOf(date: LocalDate, today: LocalDate, recordDate: Option[LocalDate] = None): LocalDate = {
    val day = recordDate.getOrElse(date.minusDays(1))
    if (day.isAfter(today)) today else day
  }

  /** The units of every account that held some on the day of the payment, in account order. */
  def heldOn(steps: UnitSteps, date: LocalDate, today: LocalDate, recordDate: Option[LocalDate] = None): List[(AccountId, JBigDecimal)] =
    steps.byAccountAt(dayOf(date, today, recordDate))

  /**
   * The amounts of an entry that closed a part of a payment of `settings` paid to `payout`; `system` are the accounts that do not count as holding
   * the reinvested units.
   */
  def recordedAmounts(settings: HoldingSettings, entry: Entry, payout: AccountId, system: Set[AccountId] = Set.empty): RecordedAmounts = {
    // The payout account may also hold the security, so its posting of the paid asset is the one that is not in the held asset.
    val onPayout = entry.postings.filter(_.account == payout)
    val asset = onPayout.find(_.asset != settings.asset).orElse(onPayout.headOption).orElse(entry.postings.headOption).fold(settings.asset)(_.asset)
    val postings = entry.postings.filter(_.asset == asset).zipWithIndex

    def sumOn(account: AccountId): JBigDecimal =
      postings.filter(_._1.account == account).map(_._1.amount.value.bigDecimal).foldLeft(JBigDecimal.ZERO)(_.add(_))

    if (!entry.kind.contains(EntryKind.Income)) {
      val net = sumOn(payout)
      RecordedAmounts(entry.id, asset, net, Nil, net)
    } else {
      val (taxes, _) = settings.taxes.foldLeft((List.empty[JBigDecimal], Set.empty[Int])) { case ((found, used), tax) =>
        postings.find((p, i) => p.account == tax.account && !used.contains(i)) match {
          case Some((p, i)) => (found :+ p.amount.value.bigDecimal, used + i)
          case None         => (found :+ JBigDecimal.ZERO, used)
        }
      }
      val gross      = sumOn(settings.incomeAccount).negate
      val reinvested = entry.postings
        .filter(p => p.asset == settings.asset && p.amount.value.signum > 0 && !system.contains(p.account))
        .map(_.amount.value.bigDecimal)
        .foldLeft(JBigDecimal.ZERO)(_.add(_))
      RecordedAmounts(entry.id, asset, gross, taxes, taxes.foldLeft(gross)(_.subtract(_)), reinvested)
    }
  }

  /** `units × perUnit` rounded once, half-up, to `scale`. */
  def grossOf(units: JBigDecimal, perUnit: JBigDecimal, scale: Int): JBigDecimal = units.multiply(perUnit).setScale(scale, RoundingMode.HALF_UP)

  /** The postings of a taxable payment: the net to the payout, each non-zero tax and the gross from the income category with the subject. */
  def incomePostings(
      settings: HoldingSettings,
      subject: SubjectId,
      asset: AssetId,
      payout: AccountId,
      gross: JBigDecimal,
      taxes: List[JBigDecimal],
      net: JBigDecimal
  ): List[Posting] =
    posting(payout, asset, net, None) :: incomeSide(settings, subject, asset, gross, taxes)

  /** The taxes withheld and the gross from the income category, which an income entry holds against the money that arrived. */
  def incomeSide(settings: HoldingSettings, subject: SubjectId, asset: AssetId, gross: JBigDecimal, taxes: List[JBigDecimal]): List[Posting] =
    settings.taxes.zip(taxes).filter(_._2.signum != 0).map((t, a) => posting(t.account, asset, a, Some(subject))) :+
      posting(settings.incomeAccount, asset, gross.negate, Some(subject))

  /** A taxable payment linked to an entry: the inflow as it was, then the taxes and the gross. */
  def linkedIncomePostings(
      settings: HoldingSettings,
      subject: SubjectId,
      asset: AssetId,
      inflow: Posting,
      gross: JBigDecimal,
      taxes: List[JBigDecimal]
  ): List[Posting] = inflow :: incomeSide(settings, subject, asset, gross, taxes)

  /** An untaxed payment linked to an entry: the inflow as it was in place of the posting the payment would make to its payout. */
  def linkedUntaxed(payment: UntaxedEntry, payout: AccountId, asset: AssetId, inflow: Posting): UntaxedEntry = {
    val at = payment.postings.lastIndexWhere(p => p.account == payout && p.asset == asset && p.amount.value.signum > 0)
    payment.copy(postings = payment.postings.patch(at, List(inflow), 1))
  }

  private def posting(account: AccountId, asset: AssetId, amount: JBigDecimal, who: Option[SubjectId]): Posting =
    Posting(account, asset, Amount.unchecked(BigDecimal(amount)), who, Tags.empty)

  /** The purchase of `units` for `cost` out of the payout account: the cost through `Conversion` against the units, which arrive on `account`. */
  def reinvestPostings(
      heldAsset: AssetId,
      subject: SubjectId,
      payout: AccountId,
      paymentAsset: AssetId,
      cost: JBigDecimal,
      units: JBigDecimal,
      account: AccountId,
      conversion: AccountId
  ): List[Posting] =
    List(
      posting(payout, paymentAsset, cost.negate, Some(subject)),
      posting(conversion, paymentAsset, cost, None),
      posting(conversion, heldAsset, units.negate, None),
      posting(account, heldAsset, units, Some(subject))
    )

  /**
   * A part that is not closed by an entry: `units` of the payment, computed; without the payment (it is gone from the security) it has no amounts.
   */
  def computedPart(
      account: AccountId,
      units: JBigDecimal,
      payment: Option[PaymentPerUnit],
      settings: HoldingSettings,
      scale: Int,
      payout: Option[AccountId],
      status: PartStatus
  ): PaymentPart = {
    val gross = payment.fold(JBigDecimal.ZERO)(p => grossOf(units, p.perUnit.value.bigDecimal, scale))
    val taxes = if (payment.exists(_.taxable)) WithheldTax.of(settings.taxes, gross, scale) else Nil
    PaymentPart(
      account,
      unitsTotal(units),
      total(gross),
      taxes.map(total),
      total(WithheldTax.netOf(gross, taxes)),
      payout,
      status,
      None,
      None
    )
  }

  /**
   * The gross and taxes of a payment part linked to an entry that brought `inflow`. Without amounts the taxes are the computed ones for the part's
   * `units` and the gross is the inflow plus them; a given gross alone has its taxes computed from it; the gross minus the taxes must equal the
   * inflow.
   */
  def linkedAmounts(
      payment: PaymentPerUnit,
      settings: HoldingSettings,
      scale: Int,
      units: JBigDecimal,
      inflow: JBigDecimal,
      gross: Option[JBigDecimal],
      taxes: Option[List[JBigDecimal]]
  ): Either[HoldingPaymentAmountsInvalid, LinkedAmounts] = {
    def fine(value: JBigDecimal): Boolean = value.stripTrailingZeros.scale <= scale
    if (!payment.taxable) {
      if (taxes.exists(_.nonEmpty)) Left(HoldingPaymentAmountsInvalid("taxes"))
      else if (gross.exists(_.compareTo(inflow) != 0)) Left(HoldingPaymentAmountsInvalid("gross"))
      else Right(LinkedAmounts(inflow, Nil))
    } else {
      val owed = taxes.getOrElse(
        WithheldTax.of(settings.taxes, gross.getOrElse(grossOf(units, payment.perUnit.value.bigDecimal, scale)), scale)
      )
      val paid = gross.getOrElse(owed.foldLeft(inflow)(_.add(_)))
      val bad  =
        if (owed.size != settings.taxes.size) Some("taxes")
        else if (!fine(paid)) Some("gross")
        else
          owed.indexWhere(!fine(_)) match {
            case -1 => Option.when(WithheldTax.netOf(paid, owed).compareTo(inflow) != 0)("gross")
            case i  => Some(s"taxes[$i]")
          }
      bad.fold[Either[HoldingPaymentAmountsInvalid, LinkedAmounts]](Right(LinkedAmounts(paid, owed)))(f => Left(HoldingPaymentAmountsInvalid(f)))
    }
  }

  /**
   * The schedule: the payments of the security merged with the closed parts by date and type, each split into parts per holding account. A closed
   * part shows its units and its entry's amounts; the others are computed from the units held on the account on the day of the units. A payment that
   * is due and has no part is left out. Ordered by date, a coupon before the redemption of the same day.
   */
  def build(
      payments: List[PaymentPerUnit],
      settings: HoldingSettings,
      scaleOf: AssetId => Int,
      today: LocalDate,
      steps: UnitSteps,
      closed: Map[(LocalDate, PaymentType), Map[AccountId, ClosedPart]],
      payoutOf: (AccountId, AssetId) => Option[AccountId]
  ): List[HoldingPayment] = {
    val known = payments.filterNot(_.forecast).map(p => (p.date, p.`type`) -> p).toMap

    val fromSecurity = payments.flatMap { p =>
      val here  = if (p.forecast) Map.empty[AccountId, ClosedPart] else closed.getOrElse((p.date, p.`type`), Map.empty)
      val parts = partsOf(p, here, settings, scaleOf(p.asset), today, steps, payoutOf)
      val due   = !p.date.isAfter(today)
      Option.unless(due && parts.isEmpty)(payment(
        p.date,
        p.recordDate,
        p.`type`,
        p.asset,
        Some(p.perUnit),
        parts,
        settings,
        p.taxable,
        due,
        p.forecast
      ))
    }

    val gone = closed.toList.filterNot((key, _) => known.contains(key)).flatMap { case ((date, tpe), parts) =>
      val shown = parts.toList.sortBy(_._1.toLong).flatMap((account, c) => c.amounts.map(a => (account, c, a)))
      shown.headOption.map { (_, _, first) =>
        payment(
          date,
          None,
          tpe,
          first.asset,
          None,
          shown.map((account, c, a) => closedPart(account, c, a)),
          settings,
          taxable = false,
          due = true,
          forecast = false
        )
      }
    }

    (gone ++ fromSecurity).sortBy(p => (p.date, p.`type`.ordinal))
  }

  private def partsOf(
      p: PaymentPerUnit,
      here: Map[AccountId, ClosedPart],
      settings: HoldingSettings,
      scale: Int,
      today: LocalDate,
      steps: UnitSteps,
      payoutOf: (AccountId, AssetId) => Option[AccountId]
  ): List[PaymentPart] = {
    val held = heldOn(steps, p.date, today, p.recordDate).toMap
    val open = if (p.date.isAfter(today)) PartStatus.Upcoming else PartStatus.Due
    (held.keySet ++ here.keySet).toList.sortBy(_.toLong).map { account =>
      here.get(account) match {
        case Some(c) =>
          c.amounts.fold(computedPart(account, c.units, Some(p), settings, scale, None, PartStatus.Skipped))(a => closedPart(account, c, a))
        case None => computedPart(account, held(account), Some(p), settings, scale, payoutOf(account, p.asset), open)
      }
    }
  }

  private def closedPart(account: AccountId, c: ClosedPart, a: RecordedAmounts): PaymentPart =
    PaymentPart(
      account,
      unitsTotal(c.units),
      total(a.gross),
      a.taxes.map(total),
      total(a.net),
      c.payoutAccount,
      c.status,
      Some(a.entry),
      Option.when(a.reinvested.signum > 0)(unitsTotal(a.reinvested))
    )

  // The totals count the parts that are not skipped; the payment is closed when it has parts and every one is.
  private def payment(
      date: LocalDate,
      recordDate: Option[LocalDate],
      tpe: PaymentType,
      asset: AssetId,
      perUnit: Option[Total],
      parts: List[PaymentPart],
      settings: HoldingSettings,
      taxable: Boolean,
      due: Boolean,
      forecast: Boolean
  ): HoldingPayment = {
    val counted                              = parts.filter(_.status != PartStatus.Skipped)
    def sum(of: PaymentPart => Total): Total = total(counted.foldLeft(JBigDecimal.ZERO)((s, p) => s.add(of(p).value.bigDecimal)))
    val taxCount                             = if (parts.isEmpty) (if (taxable) settings.taxes.size else 0) else parts.map(_.taxes.size).max
    HoldingPayment(
      date,
      recordDate,
      tpe,
      asset,
      perUnit,
      parts,
      total(counted.foldLeft(JBigDecimal.ZERO)((s, p) => s.add(p.units.value.bigDecimal))),
      sum(_.gross),
      List.tabulate(taxCount)(i =>
        total(counted.foldLeft(JBigDecimal.ZERO)((s, p) => s.add(p.taxes.lift(i).fold(JBigDecimal.ZERO)(_.value.bigDecimal))))
      ),
      sum(_.net),
      if (parts.nonEmpty && parts.forall(_.status.closed)) PaymentStatus.Closed else if (due) PaymentStatus.Due else PaymentStatus.Upcoming,
      forecast
    )
  }

  private def total(value: JBigDecimal): Total = Total.unchecked(BigDecimal(value))

  private def units(value: JBigDecimal): Total = {
    val stripped = value.stripTrailingZeros
    total(if (stripped.scale < 0) stripped.setScale(0) else stripped)
  }

  def unitsTotal(value: JBigDecimal): Total = units(value)
}
