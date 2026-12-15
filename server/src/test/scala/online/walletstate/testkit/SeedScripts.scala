package online.walletstate.testkit

import zio.*

import scala.io.{Codec, Source}

/** The migrations that seed reference data, which the test database empties before every test. */
object SeedScripts {

  private def script(path: String): Task[String] = ZIO.attemptBlocking(Source.fromResource(path)(using Codec.UTF8).mkString)

  /** The seeds in the order Flyway runs them, as a transaction without a wallet. */
  val seed: Task[Unit] =
    ZIO.foreachDiscard(
      List(
        "icons/V0.1.1__currency_icons.sql",
        "icons/V0.1.2__crypto_icons.sql",
        "icons/V0.1.3__category_icons.sql",
        "wallets/V0.1.1__fiat_currencies.sql",
        "wallets/V0.1.2__crypto_assets.sql",
        "marketdata/V0.1.1__coingecko_mapping.sql"
      )
    )(name => script(s"db/migration/$name").flatMap(TestSql.executeAsApp))
}
