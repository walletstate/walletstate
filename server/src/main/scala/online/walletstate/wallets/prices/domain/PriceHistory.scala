package online.walletstate.wallets.prices.domain

import online.walletstate.wallets.api.{AssetId, EntryId, PriceSource, PriceValue, SeriesPeriod, SeriesStep}
import zio.schema.{DeriveSchema, Schema}

import java.time.{Instant, LocalDate, ZoneId}

/** A quote of a series with the entry it comes from, when it is a derived one. */
final case class Observation(quote: Quote, entry: Option[EntryId])

/** The asset has prices against `counter` from `source`: the instants of the first and the newest one so far, none when all are of the future. */
final case class PricedPair(counter: AssetId, source: PriceSource, firstAt: Option[Instant], newestAt: Option[Instant])

/** The last price before the period, as the price of the series' asset in its counter. */
final case class PriceOpening(at: Instant, value: PriceValue, source: PriceSource, entry: Option[EntryId])

object PriceOpening {
  given Schema[PriceOpening] = DeriveSchema.gen[PriceOpening]
}

/** The last price of a step: `from` and `to` are the days of the step inside the period. */
final case class PricePoint(from: LocalDate, to: LocalDate, at: Instant, value: PriceValue, source: PriceSource, entry: Option[EntryId])

object PricePoint {
  given Schema[PricePoint] = DeriveSchema.gen[PricePoint]
}

final case class PriceSeriesView(
    asset: AssetId,
    counter: Option[AssetId],
    counters: List[AssetId],
    sources: List[PriceSource],
    step: SeriesStep,
    period: Option[SeriesPeriod],
    opening: Option[PriceOpening],
    points: List[PricePoint]
)

object PriceSeriesView {
  given Schema[PriceSeriesView] = DeriveSchema.gen[PriceSeriesView]
}

/** The pure part of the price series of one asset. */
object PriceHistory {

  /** The shortest step that splits the period into no more points than a series may have; a day without a period. */
  def step(period: Option[SeriesPeriod]): SeriesStep =
    period.fold(SeriesStep.Day)(p => SeriesStep.values.find(_.count(p.from, p.to) <= SeriesStep.Limit).getOrElse(SeriesStep.Year))

  /** The counters, the one with the newest price first; those priced only in the future come last. */
  def counters(pairs: List[PricedPair]): List[AssetId] =
    pairs
      .groupMapReduce(_.counter)(_.newestAt)(Ordering[Option[Instant]].max)
      .toList
      .sortBy((counter, newest) => (newest, -counter.toLong))(using Ordering[(Option[Instant], Long)].reverse)
      .map(_._1)

  def sources(pairs: List[PricedPair]): List[PriceSource] = PriceSource.values.toList.filter(s => pairs.exists(_.source == s))

  /**
   * The counter to show when none is asked for, among those priced by the chosen sources (all of them when none is): the first of `preferred`, else
   * the one with the newest price.
   */
  def defaultCounter(pairs: List[PricedPair], chosen: Set[PriceSource], preferred: List[AssetId]): Option[AssetId] = {
    val usable     = pairs.filter(_.newestAt.isDefined)
    val all        = counters(usable)
    val priced     = usable.filter(p => chosen.contains(p.source)).map(_.counter).toSet
    val candidates = Some(all.filter(priced.contains)).filter(_.nonEmpty).getOrElse(all)
    preferred.find(candidates.contains).orElse(candidates.headOption)
  }

  // As the conversion: the later instant, then the stronger source, then the direct price.
  private def competing(asset: AssetId): Ordering[Observation] =
    Ordering.by[Observation, Quote](_.quote)(using Conversion.quoteOrder).orElseBy(_.quote.base == asset)

  private def winner(asset: AssetId, observations: List[Observation]): Option[PriceOpening] =
    observations.maxOption(using competing(asset)).map { o =>
      val value = PriceValue.unchecked(Conversion.oriented(o.quote, o.quote.base == asset))
      PriceOpening(o.quote.at, value, o.quote.source, o.entry)
    }

  /** The price of `asset` among the observations of the chosen sources made before the period. */
  def opening(asset: AssetId, chosen: Set[PriceSource], before: List[Observation]): Option[PriceOpening] =
    winner(asset, before.filter(o => chosen.contains(o.quote.source)))

  /** The last price of the chosen sources in every step that has one, oldest first. */
  def points(
      asset: AssetId,
      chosen: Set[PriceSource],
      step: SeriesStep,
      period: SeriesPeriod,
      zone: ZoneId,
      observations: List[Observation]
  ): List[PricePoint] =
    observations
      .filter(o => chosen.contains(o.quote.source))
      .groupBy(o => step.start(o.quote.at.atZone(zone).toLocalDate))
      .toList
      .sortBy(_._1.toEpochDay)
      .flatMap { (start, found) =>
        val from = if (start.isBefore(period.from)) period.from else start
        val end  = step.end(start)
        val to   = if (end.isAfter(period.to)) period.to else end
        winner(asset, found).map(p => PricePoint(from, to, p.at, p.value, p.source, p.entry))
      }
}
