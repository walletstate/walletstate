package online.walletstate.marketdata.service

import online.walletstate.marketdata.api.{PriceJobKey, RunProblem}
import online.walletstate.marketdata.domain.JobOutcome
import online.walletstate.marketdata.service.PriceJobImpl.*
import online.walletstate.marketdata.sources.CoinGeckoClient
import online.walletstate.wallets.api.{Asset, PriceData}
import zio.*

import java.time.LocalDate

/** The price of mapped coins in US dollars: today's from the current price, a past day's from the first price point of that day. */
final case class CoinGeckoJob(client: CoinGeckoClient, config: MarketDataConfig) extends PriceJobImpl {
  val key: PriceJobKey = PriceJobKey.CoinGecko

  def load(request: LoadRequest): UIO[JobOutcome] =
    currency(request.catalogue, "USD") match {
      case Left(problem) => ZIO.succeed(problem)
      case Right(usd)    =>
        val (found, invalid) = resolve(key, request.mapping, request.catalogue)
        val keyed            = found.collect { case (asset, Some(k)) => asset -> k.value }
        val missing          = found.collect { case (asset, None) => RunProblem(Some(asset.id), None, "no key in the source") }
        for {
          today <- config.today
          now   <- if (request.dates.contains(today)) current(today, keyed, usd) else ZIO.succeed(JobOutcome.empty)
          past  <- previous(request.dates.filter(_.isBefore(today)), keyed, usd)
        } yield JobOutcome(Nil, invalid ++ missing) ++ now ++ past
    }

  private def current(today: LocalDate, keyed: List[(Asset, String)], usd: Asset): UIO[JobOutcome] =
    ZIO.foldLeft(keyed.grouped(CoinGeckoJob.IdsPerCall).toList)(JobOutcome.empty) { (acc, chunk) =>
      client
        .now(chunk.map(_._2))
        .fold(
          e => JobOutcome.problem(None, Some(today), e.message),
          prices => {
            val results = chunk.map((asset, id) =>
              prices.get(id).toRight(RunProblem(Some(asset.id), Some(today), s"no price for $id")).flatMap(raw =>
                price(asset, usd, config.startOf(today), raw).left.map(_.copy(date = Some(today)))
              )
            )
            JobOutcome(results.collect { case Right(p) => p }, results.collect { case Left(p) => p })
          }
        )
        .map(acc ++ _)
    }

  private def previous(dates: List[LocalDate], keyed: List[(Asset, String)], usd: Asset): UIO[JobOutcome] =
    if (dates.isEmpty) ZIO.succeed(JobOutcome.empty)
    else {
      val to = config.startOf(dates.max.plusDays(1))
      // The source refuses a start older than 365 days; the earliest allowed day starts a few hours before that limit.
      ZIO.clockWith(_.instant).flatMap { now =>
        val limit = now.minus(CoinGeckoJob.History).plus(CoinGeckoJob.Margin)
        val first = config.startOf(dates.min)
        loadRange(dates, keyed, usd, if (first.isBefore(limit)) limit else first, to)
      }
    }

  private def loadRange(
      dates: List[LocalDate],
      keyed: List[(Asset, String)],
      usd: Asset,
      from: java.time.Instant,
      to: java.time.Instant
  ): UIO[JobOutcome] = {
    ZIO.foldLeft(keyed)(JobOutcome.empty) { (acc, target) =>
      val (asset, id) = target
      client
        .range(id, from, to)
        .fold(
          e => JobOutcome.problem(Some(asset.id), None, e.message),
          points => {
            val results = dates.sorted.map { date =>
              val (lo, hi) = (config.startOf(date), config.startOf(date.plusDays(1)))
              points
                .find((t, _) => !t.isBefore(lo) && t.isBefore(hi))
                .toRight(RunProblem(Some(asset.id), Some(date), s"no price for $id"))
                .flatMap((_, raw) => price(asset, usd, lo, raw).left.map(_.copy(date = Some(date))))
            }
            JobOutcome(results.collect { case Right(p) => p }, results.collect { case Left(p) => p })
          }
        )
        .map(acc ++ _)
    }
  }
}

object CoinGeckoJob {
  val IdsPerCall: Int             = 100
  val History: java.time.Duration = java.time.Duration.ofDays(365)
  val Margin: java.time.Duration  = java.time.Duration.ofHours(1)
}
