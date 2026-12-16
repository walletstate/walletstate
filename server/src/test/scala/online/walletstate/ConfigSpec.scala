package online.walletstate

import online.walletstate.common.http.HttpConfig
import online.walletstate.auth.AuthConfig
import online.walletstate.common.config.ConfigSource
import online.walletstate.marketdata.service.MarketDataConfig
import online.walletstate.wallets.prices.service.PricesConfig
import zio.*
import zio.test.*

object ConfigSpec extends ZIOSpecDefault {

  private def load[A](config: Config[A], env: Map[String, String]): IO[Config.Error, A] =
    ZIO.config(config).withConfigProvider(ConfigSource.providerFor(env))

  def spec = suite("Configuration")(
    test("environment overrides a default") {
      for {
        default    <- load(HttpConfig.config, Map.empty)
        overridden <- load(HttpConfig.config, Map("HTTP_PORT" -> "9090"))
      } yield assertTrue(default.port == 8081, overridden.port == 9090)
    },
    test("missing secret stops startup with a message naming it") {
      for {
        error <- load(AuthConfig.config, Map.empty).flip
      } yield assertTrue(ConfigSource.describe(error).contains("auth.token-secret"))
    },
    test("market data runs its scheduler in Kyiv at 03:00 by default and the environment changes that") {
      for {
        default    <- load(MarketDataConfig.config, Map.empty)
        overridden <- load(
          MarketDataConfig.config,
          Map(
            "MARKETDATA_SCHEDULER_ENABLED" -> "false",
            "MARKETDATA_ZONE"              -> "Europe/Warsaw",
            "MARKETDATA_NBU_URL"           -> "http://nbu.test",
            "MARKETDATA_COINGECKO_KEY"     -> "demo"
          )
        )
        wrong <- load(MarketDataConfig.config, Map("MARKETDATA_ZONE" -> "Nowhere/Land")).flip
      } yield assertTrue(
        default.schedulerEnabled,
        default.zone.getId == "Europe/Kyiv",
        default.dailyAt.toString == "03:00",
        default.nbuUrl == "https://bank.gov.ua",
        default.coinGeckoUrl == "https://api.coingecko.com",
        default.inzhurUrl == "https://www.inzhur.reit",
        default.coinGeckoKey.isEmpty,
        !overridden.schedulerEnabled,
        overridden.zone.getId == "Europe/Warsaw",
        overridden.nbuUrl == "http://nbu.test",
        overridden.coinGeckoKey.contains("demo"),
        ConfigSource.describe(wrong).contains("marketdata.zone")
      )
    },
    test("prices pivots default to USD and UAH and the environment replaces the list") {
      for {
        default    <- load(PricesConfig.config, Map.empty)
        overridden <- load(PricesConfig.config, Map("PRICES_PIVOTS" -> " eur, usd"))
      } yield assertTrue(default.pivots == List("USD", "UAH"), overridden.pivots == List("EUR", "USD"))
    },
    test("durations and secrets are read") {
      for {
        auth <- load(AuthConfig.config, Map("AUTH_TOKEN_SECRET" -> "s3cret", "AUTH_DEFAULT_TTL" -> "2 hours"))
      } yield assertTrue(
        auth.defaultTtl == 2.hours,
        auth.rememberMeTtl == 30.days,
        auth.tokenSecret.stringValue == "s3cret"
      )
    }
  )
}
