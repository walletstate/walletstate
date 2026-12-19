package online.walletstate.dashboards

import online.walletstate.common.WalletStateModule
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.common.ids.IdGenerator
import online.walletstate.dashboards.http.DashboardsRoutes
import online.walletstate.dashboards.service.DashboardsServiceLive
import zio.*

final case class DashboardsModule(http: DashboardsRoutes) extends WalletStateModule {
  val migrations: Option[String]      = Some(DashboardsModule.Migrations)
  val routes: List[WalletStateRoutes] = List(http)
}

object DashboardsModule {
  val Migrations = "dashboards"

  val layer: ZLayer[WalletStateQuill & IdGenerator, Nothing, DashboardsModule] =
    ZLayer.makeSome[WalletStateQuill & IdGenerator, DashboardsModule](
      DashboardsServiceLive.layer,
      ZLayer.fromFunction(DashboardsRoutes.apply),
      ZLayer.fromFunction(DashboardsModule.apply)
    )
}
