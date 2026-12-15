package online.walletstate.wallets.management.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.ids.WalletId
import online.walletstate.wallets.api.DisplayAssetNotEnabled
import online.walletstate.wallets.management.domain.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait WalletsEndpoints extends WalletStateEndpoints {
  private val Tag = "Wallets"

  val list =
    Endpoint(RoutePattern.GET / "api" / "wallets")
      .walletStateEndpoint(Tag)
      .out[List[WalletSummary]]

  val create =
    Endpoint(RoutePattern.POST / "api" / "wallets")
      .walletStateEndpoint(Tag)
      .in[CreateWallet]
      .out[Wallet](Status.Created)
      .setsAuthCookie
      .validates(WalletsValidation.create)

  val enter =
    Endpoint(RoutePattern.POST / "api" / "wallets" / WalletId.path("walletId") / "enter")
      .walletStateEndpoint(Tag)
      .out[Wallet]
      .setsAuthCookie
      .errors[WalletNotFound]

  val current =
    Endpoint(RoutePattern.GET / "api" / "wallets" / "current")
      .walletStateEndpoint(Tag)
      .summary("Get the current wallet")
      .description(
        "Returns the wallet this connection works in: its name, time zone (which defines dates), reporting currency and creator."
      )
      .out[Wallet]

  val update =
    Endpoint(RoutePattern.PUT / "api" / "wallets" / "current")
      .walletStateEndpoint(Tag)
      .summary("Update the current wallet")
      .description(
        "Replaces the wallet's name, time zone and reporting currency (displayAsset, or null for none). Only the Owner can rename it; the reporting currency must be enabled in the wallet."
      )
      .in[UpdateWallet]
      .out[Wallet]
      .errors[NotWalletOwner | DisplayAssetNotEnabled]
      .validates(WalletsValidation.update)

  val zones =
    Endpoint(RoutePattern.GET / "api" / "zones")
      .walletStateEndpoint("Zones")
      .out[ZoneList]

  val endpoints: List[ApiOperation] = List(
    list.operation("listWallets", ApiLevel.User),
    create.operation("createWallet", ApiLevel.User),
    enter.operation("enterWallet", ApiLevel.User),
    current.operation("getCurrentWallet", ApiLevel.Wallet),
    update.operation("updateWallet", ApiLevel.Wallet),
    zones.operation("listZones", ApiLevel.User)
  )
}

object WalletsEndpoints extends WalletsEndpoints
