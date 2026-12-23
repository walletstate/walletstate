package online.walletstate.wallets.analytics.domain

import online.walletstate.wallets.api.{AccountId, AssetId, SeriesStep}
import online.walletstate.wallets.entries.domain.{CategoryTotal, GroupTotal}
import online.walletstate.wallets.entries.domain.Total
import online.walletstate.wallets.prices.domain.UnconvertedAmount
import zio.schema.{DeriveSchema, Schema}

import java.math.BigDecimal as JBigDecimal
import java.time.LocalDate

/** The dates a series covers, both inclusive. */
final case class SeriesPeriod(from: LocalDate, to: LocalDate)

object SeriesPeriod {
  given Schema[SeriesPeriod] = DeriveSchema.gen[SeriesPeriod]
}

/** What of a step's income and expenses has no price, in its own asset. */
final case class UnconvertedFlow(asset: AssetId, income: Total, expenses: Total)

object UnconvertedFlow {
  given Schema[UnconvertedFlow] = DeriveSchema.gen[UnconvertedFlow]
}

final case class FlowPoint(from: LocalDate, to: LocalDate, complete: Boolean, income: Total, expenses: Total, unconverted: List[UnconvertedFlow])

object FlowPoint {
  given Schema[FlowPoint] = DeriveSchema.gen[FlowPoint]
}

final case class IncomeExpensesSeries(asset: AssetId, step: SeriesStep, period: Option[SeriesPeriod], points: List[FlowPoint])

object IncomeExpensesSeries {
  given Schema[IncomeExpensesSeries] = DeriveSchema.gen[IncomeExpensesSeries]
}

/** The balances of the covered accounts at the end of a day, in one asset and what has no price. */
final case class NetWorthValue(total: Total, unconverted: List[UnconvertedAmount], ownPriced: List[AssetId])

object NetWorthValue {
  given Schema[NetWorthValue] = DeriveSchema.gen[NetWorthValue]
}

final case class NetWorthPoint(
    from: LocalDate,
    to: LocalDate,
    complete: Boolean,
    total: Total,
    unconverted: List[UnconvertedAmount],
    ownPriced: List[AssetId]
)

object NetWorthPoint {
  given Schema[NetWorthPoint] = DeriveSchema.gen[NetWorthPoint]
}

final case class NetWorthSeries(
    asset: AssetId,
    step: SeriesStep,
    period: Option[SeriesPeriod],
    opening: Option[NetWorthValue],
    points: List[NetWorthPoint]
)

object NetWorthSeries {
  given Schema[NetWorthSeries] = DeriveSchema.gen[NetWorthSeries]
}

/** The sum of one asset over a day, as it was and in the target asset (empty without a price). */
final case class Converted(day: LocalDate, asset: AssetId, amount: BigDecimal, value: Option[BigDecimal], ownPriced: Boolean = false)

/** The pure part of the series: the days put into steps, and the balances carried from day to day. */
object Series {

  private def add(a: BigDecimal, b: BigDecimal): BigDecimal = BigDecimal(a.bigDecimal.add(b.bigDecimal))

  private def sum(values: Iterable[BigDecimal]): BigDecimal = values.foldLeft(BigDecimal(JBigDecimal.ZERO))(add)

  private def unconverted(items: List[Converted]): List[UnconvertedAmount] =
    items
      .filter(_.value.isEmpty)
      .groupBy(_.asset)
      .toList
      .sortBy(_._1.toLong)
      .map((asset, xs) => UnconvertedAmount(asset, Total.unchecked(sum(xs.map(_.amount)))))

  private def total(items: List[Converted]): Total = Total.unchecked(sum(items.flatMap(_.value)))

  private def ownPriced(items: List[Converted]): List[AssetId] = items.filter(_.ownPriced).map(_.asset).distinct.sortBy(_.toLong)

  private def byStep(step: SeriesStep, items: List[Converted]): Map[LocalDate, List[Converted]] = items.groupBy(i => step.start(i.day))

  /** Each step's income and expenses: the converted sums of its days added at full precision, and the ones without a price by asset. */
  def flows(step: SeriesStep, buckets: List[Bucket], income: List[Converted], expenses: List[Converted]): List[FlowPoint] = {
    val earned = byStep(step, income)
    val spent  = byStep(step, expenses)
    buckets.map { b =>
      val key  = step.start(b.from)
      val in   = earned.getOrElse(key, Nil)
      val out  = spent.getOrElse(key, Nil)
      val rows = (unconverted(in) ++ unconverted(out)).map(_.asset).distinct.sortBy(_.toLong).map { asset =>
        val of = (items: List[Converted]) => Total.unchecked(sum(items.filter(i => i.asset == asset && i.value.isEmpty).map(_.amount)))
        UnconvertedFlow(asset, of(in), of(out))
      }.filterNot(r => r.income.isZero && r.expenses.isZero)
      FlowPoint(b.from, b.to, b.complete, total(in), total(out), rows)
    }
  }

  /** The converted balances of the covered accounts at the end of a step, one list per bucket. */
  def worth(buckets: List[Bucket], balances: List[List[Converted]]): List[NetWorthPoint] =
    buckets.zip(balances).map((b, items) => NetWorthPoint(b.from, b.to, b.complete, total(items), unconverted(items), ownPriced(items)))

  /**
   * The converted sums of categories added up per category: in `into` what has a price, in its own asset what has none. Zero sums are kept; the
   * caller drops what is zero on both sides.
   */
  def categories(into: AssetId, items: List[(AccountId, Converted)]): List[CategoryTotal] =
    grouped(into, items).map(g => CategoryTotal(g.group, g.asset, g.amount))

  /** The same for any group: the converted sums added up per group and asset. */
  def grouped[K](into: AssetId, items: List[(K, Converted)]): List[GroupTotal[K]] = {
    val priced = items.collect { case (group, c) if c.value.isDefined => (group, into) -> c.value.get }
    val apart  = items.collect { case (group, c) if c.value.isEmpty => (group, c.asset) -> c.amount }
    (priced ++ apart).groupMap(_._1)(_._2).toList.map { case ((group, asset), xs) => GroupTotal(group, asset, Total.unchecked(sum(xs))) }
  }

  def value(items: List[Converted]): NetWorthValue = NetWorthValue(total(items), unconverted(items), ownPriced(items))

  /** The balance of every asset at the end of each of `days` (oldest first) from the changes per day; zero balances are left out. */
  def balancesAt(deltas: List[(LocalDate, AssetId, BigDecimal)], days: List[LocalDate]): List[Map[AssetId, BigDecimal]] = {
    val sorted  = deltas.sortBy(_._1.toEpochDay)
    val pending = sorted.iterator.buffered
    var held    = Map.empty[AssetId, BigDecimal]
    days.map { day =>
      while (pending.hasNext && !pending.head._1.isAfter(day)) {
        val (_, asset, delta) = pending.next()
        held = held.updated(asset, add(held.getOrElse(asset, BigDecimal(JBigDecimal.ZERO)), delta))
      }
      held.filter(_._2.signum != 0)
    }
  }
}
