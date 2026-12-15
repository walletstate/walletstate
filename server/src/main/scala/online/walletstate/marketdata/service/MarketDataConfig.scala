package online.walletstate.marketdata.service

import online.walletstate.marketdata.domain.DailyAt
import zio.*
import zio.config.*
import zio.config.magnolia.{DeriveConfig, deriveConfig}

import java.time.{Instant, LocalDate, LocalTime, ZoneId}

/**
 * `zone` is the zone of the day a price belongs to (the start of the day is its time) and of the daily start at `dailyAt`; both exist for tests. The
 * base urls let tests point the sources at a stub server.
 */
final case class MarketDataConfig(
    schedulerEnabled: Boolean,
    zone: ZoneId,
    dailyAt: LocalTime,
    nbuUrl: String,
    coinGeckoUrl: String,
    inzhurUrl: String,
    coinGeckoKey: Option[String]
) {
  def schedule: DailyAt = DailyAt(zone, dailyAt)

  /** The time of the price of a date. */
  def startOf(date: LocalDate): Instant = date.atStartOfDay(zone).toInstant

  def today: UIO[LocalDate] = Clock.instant.map(schedule.dateOf)
}

object MarketDataConfig {
  given DeriveConfig[ZoneId] =
    DeriveConfig.from(
      Config.string.mapOrFail(raw =>
        scala.util.Try(ZoneId.of(raw)).toEither.left.map(e => Config.Error.InvalidData(Chunk.empty, s"Unknown time zone $raw: ${e.getMessage}"))
      )
    )

  val config: Config[MarketDataConfig] = deriveConfig[MarketDataConfig].mapKey(toKebabCase).nested("marketdata")

  val layer: ZLayer[Any, Config.Error, MarketDataConfig] = ZLayer(ZIO.config(config))
}
