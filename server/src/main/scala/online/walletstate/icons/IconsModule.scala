package online.walletstate.icons

import online.walletstate.common.WalletStateModule
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.icons.api.{GlobalIcons, Icons}
import online.walletstate.icons.http.IconsRoutes
import online.walletstate.icons.service.{GlobalIconsLive, IconsServiceLive}
import zio.*

final case class IconsModule(http: IconsRoutes) extends WalletStateModule {
  val migrations: Option[String]      = Some(IconsModule.Migrations)
  val routes: List[WalletStateRoutes] = List(http)
}

object IconsModule {
  val Migrations = "icons"

  /** The module with the lookup and the global management that `wallets` and `admin` use through `icons.api`. */
  val layer: ZLayer[WalletStateQuill, Nothing, IconsModule & Icons & GlobalIcons] =
    IconsServiceLive.layer >>>
      ZLayer.fromZIOEnvironment(
        ZIO.service[IconsServiceLive].map(icons =>
          ZEnvironment[IconsModule, Icons, GlobalIcons](IconsModule(IconsRoutes(icons)), icons, GlobalIconsLive(icons))
        )
      )
}
