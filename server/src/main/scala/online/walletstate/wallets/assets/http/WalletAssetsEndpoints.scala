package online.walletstate.wallets.assets.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.icons.api.IconNotFound
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.domain.WalletAssetView
import zio.http.*
import zio.http.endpoint.Endpoint

trait WalletAssetsEndpoints extends WalletStateEndpoints {
  private val Tag = "WalletAssets"

  val listWalletAssets =
    Endpoint(RoutePattern.GET / "api" / "wallet-assets")
      .walletStateEndpoint(Tag)
      .summary("List the assets enabled in the wallet")
      .description(
        "Returns the assets the wallet works with: only these can appear in accounts and postings. One of them may be the reporting currency (displayAsset of the wallet)."
      )
      .out[List[WalletAssetView]]

  val enableAsset =
    Endpoint(RoutePattern.POST / "api" / "wallet-assets")
      .walletStateEndpoint(Tag)
      .summary("Enable an asset in the wallet")
      .description(
        "Adds a catalogue asset to the wallet's assets so accounts and entries can use it. Find the asset id with listAssets."
      )
      .in[EnableAssetBody]
      .out[WalletAssetView]
      .errors[AssetNotFound | WalletAssetLimitReached]

  val updateWalletAsset =
    Endpoint(RoutePattern.PUT / "api" / "wallet-assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .summary("Update a wallet asset")
      .description(
        "Changes the wallet-specific settings of an enabled asset: its display name, icon and tags."
      )
      .in[UpdateWalletAssetBody]
      .out[WalletAssetView]
      .errors[WalletAssetNotFound | WalletAssetFolderNotFound | IconNotFound]
      .validates(WalletAssetsValidation.update)

  val moveWalletAsset =
    Endpoint(RoutePattern.POST / "api" / "wallet-assets" / AssetId.path("assetId") / "move")
      .walletStateEndpoint(Tag)
      .summary("Move a wallet asset to another folder")
      .description(
        "Moves an enabled asset to a folder of the assets tree, at a given position."
      )
      .in[MoveWalletAssetBody]
      .out[WalletAssetView]
      .errors[WalletAssetNotFound | WalletAssetFolderNotFound]
      .validates(WalletAssetsValidation.move)

  val disableAsset =
    Endpoint(RoutePattern.POST / "api" / "wallet-assets" / AssetId.path("assetId") / "disable")
      .walletStateEndpoint(Tag)
      .summary("Disable an asset in the wallet")
      .description(
        "Removes an asset from the wallet's enabled assets. The reporting currency cannot be disabled."
      )
      .out[WalletAssetView]
      .errors[WalletAssetNotFound | DisplayAssetCannotBeDisabled]

  val endpoints: List[ApiOperation] = List(
    listWalletAssets.operation("listWalletAssets", ApiLevel.Wallet),
    enableAsset.operation("enableAsset", ApiLevel.Wallet),
    updateWalletAsset.operation("updateWalletAsset", ApiLevel.Wallet),
    moveWalletAsset.operation("moveWalletAsset", ApiLevel.Wallet),
    disableAsset.operation("disableAsset", ApiLevel.Wallet)
  )
}

object WalletAssetsEndpoints extends WalletAssetsEndpoints
