package online.walletstate.system

import online.walletstate.common.WalletStateModule
import online.walletstate.common.db.Migrations
import online.walletstate.common.http.WalletStateRoutes
import zio.*

import javax.sql.DataSource

final case class SystemModule(http: SystemRoutes) extends WalletStateModule {
  val migrations: Option[String]      = None
  val routes: List[WalletStateRoutes] = List(http)
}

object SystemModule {
  val layer: ZLayer[DataSource & Migrations, Nothing, SystemModule] =
    HealthCheck.layer >>> ZLayer.fromFunction((h: HealthCheck) => SystemModule(SystemRoutes(h)))
}
