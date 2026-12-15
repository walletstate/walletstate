package online.walletstate.marketdata.service

import online.walletstate.marketdata.api.{PriceJobKey, RunProblem}
import online.walletstate.marketdata.domain.JobOutcome
import online.walletstate.marketdata.service.PriceJobImpl.*
import online.walletstate.marketdata.sources.NbuClient
import online.walletstate.wallets.api.{Asset, AssetType}
import zio.*

import java.time.LocalDate

/** The official rate of every active global currency the NBU publishes, in hryvnias. */
final case class NbuRatesJob(client: NbuClient, config: MarketDataConfig) extends PriceJobImpl {
  val key: PriceJobKey = PriceJobKey.NbuRates

  def load(request: LoadRequest): UIO[JobOutcome] =
    currency(request.catalogue, "UAH") match {
      case Left(problem) => ZIO.succeed(problem)
      case Right(uah)    =>
        val targets: Map[String, Asset] =
          request.catalogue
            .identified(AssetType.Fiat, Iso4217)
            .map((asset, code) => code.value.toUpperCase -> asset)
            .filterNot(_._1 == "UAH")
            .toMap
        request.dates match {
          case Nil          => ZIO.succeed(JobOutcome.empty)
          case date :: Nil  => day(date, targets, uah)
          case first :: all => range(first, all.last, targets, uah)
        }
    }

  private def day(date: LocalDate, targets: Map[String, Asset], uah: Asset): UIO[JobOutcome] =
    client
      .day(date)
      .fold(
        e => JobOutcome.problem(None, Some(date), e.message),
        rates =>
          if (rates.isEmpty) JobOutcome.problem(None, Some(date), "the NBU published no rates for this date")
          else priced(for { (code, asset) <- targets.toList; rate <- rates.get(code).toList } yield (asset, date, rate), uah)
      )

  // One call per currency over the whole range: the currencies are those the NBU published on the last date.
  private def range(from: LocalDate, to: LocalDate, targets: Map[String, Asset], uah: Asset): UIO[JobOutcome] =
    client.day(to).either.flatMap {
      case Left(e)      => ZIO.succeed(JobOutcome.problem(None, Some(to), e.message))
      case Right(rates) =>
        val codes = if (rates.isEmpty) targets.keys.toList.sorted else targets.keys.filter(rates.contains).toList.sorted
        ZIO
          .foreach(codes) { code =>
            val asset = targets(code)
            client
              .range(code, from, to)
              .fold(
                e => (List.empty[(Asset, LocalDate, BigDecimal)], List(RunProblem(Some(asset.id), None, e.message))),
                found =>
                  (found.toList.map((d, r) => (asset, d, r)), Nil)
              )
          }
          .map { results =>
            val rows     = results.flatMap(_._1)
            val problems = results.flatMap(_._2)
            val have     = rows.map(_._2).toSet
            val gaps     = Iterator.iterate(from)(_.plusDays(1)).takeWhile(!_.isAfter(to)).filterNot(have).toList
            priced(rows, uah) ++ JobOutcome(Nil, problems ++ gaps.map(d => RunProblem(None, Some(d), "the NBU published no rates for this date")))
          }
    }

  private def priced(rows: List[(Asset, LocalDate, BigDecimal)], uah: Asset): JobOutcome = {
    val results = rows.map((asset, date, rate) => price(asset, uah, config.startOf(date), rate).left.map(_.copy(date = Some(date))))
    JobOutcome(results.collect { case Right(p) => p }, results.collect { case Left(p) => p })
  }
}
