package online.walletstate.marketdata

import online.walletstate.common.WalletStateModule
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.common.ids.IdGenerator
import online.walletstate.marketdata.api.{PriceJobKey, PriceJobs}
import online.walletstate.marketdata.service.*
import online.walletstate.marketdata.sources.*
import online.walletstate.system.BuildVersion
import online.walletstate.wallets.api.{GlobalAssets, GlobalBondTerms, MarketPrices}
import zio.*
import zio.http.Client

/** The price jobs; it registers no routes of its own, `admin` serves them through `PriceJobs`. */
final case class MarketDataModule(jobs: PriceJobsService, config: MarketDataConfig, scope: Scope)
    extends WalletStateModule {
  val migrations: Option[String]      = Some(MarketDataModule.Migrations)
  val routes: List[WalletStateRoutes] = Nil

  override def afterMigrations: UIO[Unit] =
    jobs.closeStaleRuns *> ZIO.when(config.schedulerEnabled)(DailyScheduler(config, jobs).run.forkIn(scope)).unit
}

object MarketDataModule {
  val Migrations = "marketdata"

  /** The time between requests to the source of each job. */
  val Spacing: Map[PriceJobKey, Duration] = Map(
    PriceJobKey.NbuRates  -> 1.second,
    PriceJobKey.CoinGecko -> 2500.millis,
    PriceJobKey.Inzhur    -> 1.second
  )

  /** The four jobs over `client`; `spacing` and `pauses` are the throttle and retry pauses of the sources. */
  def jobs(
      config: MarketDataConfig,
      client: Client,
      bonds: GlobalBondTerms,
      spacing: Map[PriceJobKey, Duration] = Spacing,
      pauses: List[Duration] = SourceHttp.DefaultPauses,
      userAgent: String = s"WalletState/${BuildVersion.value}"
  ): UIO[Map[PriceJobKey, PriceJobImpl]] = {
    def http(job: PriceJobKey): UIO[SourceHttp] =
      Throttle.make(spacing.getOrElse(job, Duration.Zero)).map(SourceHttp(client, _, userAgent, pauses))
    for {
      nbu       <- http(PriceJobKey.NbuRates)
      coinGecko <- http(PriceJobKey.CoinGecko)
      inzhur    <- http(PriceJobKey.Inzhur)
    } yield List[PriceJobImpl](
      NbuRatesJob(NbuClient(nbu, config.nbuUrl), config),
      CoinGeckoJob(CoinGeckoClient(coinGecko, config.coinGeckoUrl, config.coinGeckoKey), config),
      InzhurJob(InzhurClient(inzhur, config.inzhurUrl), config),
      BondAccrualJob(bonds, config)
    ).map(j => j.key -> j).toMap
  }

  def make(
      config: MarketDataConfig,
      quill: WalletStateQuill,
      ids: IdGenerator,
      assets: GlobalAssets,
      prices: MarketPrices,
      impls: Map[PriceJobKey, PriceJobImpl],
      scope: Scope
  ): MarketDataModule = {
    val catalogue = GlobalCatalogue(assets)
    val service   = PriceJobsService(quill, ids, catalogue, JobRunner(quill, prices, catalogue, impls), config, scope)
    MarketDataModule(service, config, scope)
  }

  val layer: ZLayer[
    WalletStateQuill & IdGenerator & GlobalAssets & GlobalBondTerms & MarketPrices & Client,
    Config.Error,
    MarketDataModule & PriceJobs
  ] =
    ZLayer.scopedEnvironment {
      for {
        config <- ZIO.config(MarketDataConfig.config)
        scope  <- ZIO.scope
        quill  <- ZIO.service[WalletStateQuill]
        ids    <- ZIO.service[IdGenerator]
        assets <- ZIO.service[GlobalAssets]
        bonds  <- ZIO.service[GlobalBondTerms]
        prices <- ZIO.service[MarketPrices]
        client <- ZIO.service[Client]
        impls  <- jobs(config, client, bonds)
        module = make(config, quill, ids, assets, prices, impls, scope)
      } yield ZEnvironment[MarketDataModule, PriceJobs](module, module.jobs)
    }
}
