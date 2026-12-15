package online.walletstate.marketdata.service

import online.walletstate.marketdata.api.{PriceJobKey, RunProblem}
import online.walletstate.marketdata.domain.JobOutcome
import online.walletstate.marketdata.service.PriceJobImpl.*
import online.walletstate.marketdata.sources.InzhurClient
import zio.*

/** The net asset value of mapped Inzhur funds in hryvnias, for today. */
final case class InzhurJob(client: InzhurClient, config: MarketDataConfig) extends PriceJobImpl {
  val key: PriceJobKey = PriceJobKey.Inzhur

  def load(request: LoadRequest): UIO[JobOutcome] =
    (currency(request.catalogue, "UAH"), request.dates.headOption) match {
      case (Left(problem), _)    => ZIO.succeed(problem)
      case (_, None)             => ZIO.succeed(JobOutcome.empty)
      case (Right(uah), Some(d)) =>
        val (found, invalid) = resolve(key, request.mapping, request.catalogue)
        client.navs.fold(
          e => JobOutcome(Nil, invalid :+ RunProblem(None, Some(d), e.message)),
          navs => {
            val results = found.map { (asset, slug) =>
              slug
                .toRight(RunProblem(Some(asset.id), Some(d), "no key in the source"))
                .flatMap(k =>
                  navs.get(k.value).toRight(RunProblem(Some(asset.id), Some(d), s"no NAV for ${k.value}")).flatMap(raw =>
                    price(asset, uah, config.startOf(d), raw).left.map(_.copy(date = Some(d)))
                  )
                )
            }
            JobOutcome(results.collect { case Right(p) => p }, invalid ++ results.collect { case Left(p) => p })
          }
        )
    }
}
