package online.walletstate

import online.walletstate.admin.http.{
  AdminBondsEndpoints, AdminDistributionsEndpoints, AdminIconsEndpoints, AdminPriceJobsEndpoints, AdminPricesEndpoints, AdminUsersEndpoints,
  GlobalAssetsEndpoints
}
import online.walletstate.common.http.ApiOperation
import online.walletstate.dashboards.http.DashboardsEndpoints
import online.walletstate.icons.http.IconsEndpoints
import online.walletstate.imports.http.ImportsEndpoints
import online.walletstate.users.http.UsersEndpoints
import online.walletstate.wallets.access.http.AccessTokensEndpoints
import online.walletstate.wallets.accounts.http.AccountsEndpoints
import online.walletstate.wallets.analytics.http.AnalyticsEndpoints
import online.walletstate.wallets.assets.http.{AssetsEndpoints, WalletAssetsEndpoints}
import online.walletstate.wallets.bonds.http.BondTermsEndpoints
import online.walletstate.wallets.deposits.http.DepositsEndpoints
import online.walletstate.wallets.distributions.http.DistributionsEndpoints
import online.walletstate.wallets.entries.http.EntriesEndpoints
import online.walletstate.wallets.folders.http.FoldersEndpoints
import online.walletstate.wallets.holdings.http.HoldingsEndpoints
import online.walletstate.wallets.management.http.{InvitesEndpoints, WalletsEndpoints}
import online.walletstate.wallets.prices.http.{PricesEndpoints, ValuationEndpoints}
import online.walletstate.wallets.subjects.http.SubjectsEndpoints
import online.walletstate.wallets.tags.http.TagsEndpoints
import online.walletstate.wallets.unsorted.http.UnsortedEndpoints

/**
 * Endpoint declarations of every module, read without starting the server: the generated web client is built from them. The running server takes the
 * same list from its routes.
 */
object ApiContract {
  val endpoints: List[ApiOperation] = UsersEndpoints.endpoints ++ IconsEndpoints.endpoints ++ WalletsEndpoints.endpoints ++
    InvitesEndpoints.endpoints ++ AccessTokensEndpoints.endpoints ++
    AssetsEndpoints.endpoints ++
    WalletAssetsEndpoints.endpoints ++ FoldersEndpoints.endpoints ++ AccountsEndpoints.endpoints ++
    SubjectsEndpoints.endpoints ++ EntriesEndpoints.endpoints ++ UnsortedEndpoints.endpoints ++ AnalyticsEndpoints.endpoints ++
    PricesEndpoints.endpoints ++ ValuationEndpoints.endpoints ++ DepositsEndpoints.endpoints ++ BondTermsEndpoints.endpoints ++
    DistributionsEndpoints.endpoints ++ HoldingsEndpoints.endpoints ++ TagsEndpoints.endpoints ++ ImportsEndpoints.endpoints ++
    DashboardsEndpoints.endpoints ++
    GlobalAssetsEndpoints.endpoints ++ AdminPricesEndpoints.endpoints ++ AdminIconsEndpoints.endpoints ++ AdminBondsEndpoints.endpoints ++
    AdminDistributionsEndpoints.endpoints ++ AdminUsersEndpoints.endpoints ++ AdminPriceJobsEndpoints.endpoints
}
