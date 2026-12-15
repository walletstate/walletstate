package online.walletstate.admin

import online.walletstate.admin.http.{
  AdminBondsRoutes, AdminDistributionsRoutes, AdminIconsRoutes, AdminPriceJobsRoutes, AdminPricesRoutes, AdminUsersRoutes, GlobalAssetsRoutes
}
import online.walletstate.common.WalletStateModule
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.icons.api.GlobalIcons
import online.walletstate.marketdata.api.PriceJobs
import online.walletstate.users.api.UserAdministration
import online.walletstate.wallets.api.{GlobalAssets, GlobalBondTerms, GlobalDistributions, MarketPrices}
import zio.*

final case class AdminModule(
    globalAssets: GlobalAssetsRoutes,
    prices: AdminPricesRoutes,
    icons: AdminIconsRoutes,
    bonds: AdminBondsRoutes,
    distributions: AdminDistributionsRoutes,
    users: AdminUsersRoutes,
    priceJobs: AdminPriceJobsRoutes
) extends WalletStateModule {
  val migrations: Option[String]      = None
  val routes: List[WalletStateRoutes] = List(globalAssets, prices, icons, bonds, distributions, users, priceJobs)
}

object AdminModule {
  val layer: ZLayer[
    GlobalAssets & GlobalBondTerms & GlobalDistributions & MarketPrices & GlobalIcons & UserAdministration & PriceJobs,
    Nothing,
    AdminModule
  ] =
    ZLayer.fromFunction(GlobalAssetsRoutes.apply) ++ ZLayer.fromFunction(AdminPricesRoutes.apply) ++ ZLayer.fromFunction(AdminIconsRoutes.apply) ++
      ZLayer.fromFunction(AdminBondsRoutes.apply) ++
      ZLayer.fromFunction(AdminDistributionsRoutes.apply) ++
      ZLayer.fromFunction(AdminUsersRoutes.apply) ++ ZLayer.fromFunction(AdminPriceJobsRoutes.apply) >>>
      ZLayer.fromFunction(AdminModule.apply)
}
