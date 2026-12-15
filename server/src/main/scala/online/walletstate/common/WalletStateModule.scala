package online.walletstate.common

import online.walletstate.common.http.WalletStateRoutes
import zio.*

/** A module as the server sees it: its migration folder, if it has tables, and the routes it builds. */
trait WalletStateModule {
  def migrations: Option[String]
  def routes: List[WalletStateRoutes]

  /** Work that needs the migrated schema and must finish before the server serves. */
  def afterMigrations: UIO[Unit] = ZIO.unit
}
