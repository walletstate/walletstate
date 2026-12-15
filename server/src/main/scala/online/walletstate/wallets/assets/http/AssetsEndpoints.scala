package online.walletstate.wallets.assets.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.paging.Page
import online.walletstate.icons.api.IconNotFound
import online.walletstate.wallets.api.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait AssetsEndpoints extends WalletStateEndpoints {
  private val Tag = "Assets"

  val listAssets =
    Endpoint(RoutePattern.GET / "api" / "assets")
      .walletStateEndpoint(Tag)
      .summary("Search the asset catalogue")
      .description(
        "Lists the global assets (currencies, crypto, stocks, bonds, funds) and the wallet's custom assets, filtered by text, type or scope, one page at a time. Asset ids used elsewhere come from here."
      )
      .query(HttpCodec.query[AssetQuery])
      .out[Page[AssetView]]
      .validates(AssetsValidation.list)

  val getAsset =
    Endpoint(RoutePattern.GET / "api" / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .summary("Get an asset")
      .description(
        "Returns one asset of the catalogue: its type, ticker, name, scale (decimal places) and identifiers."
      )
      .out[AssetView]
      .errors[AssetNotFound]

  val createAsset =
    Endpoint(RoutePattern.POST / "api" / "assets")
      .walletStateEndpoint(Tag)
      .summary("Create a custom asset")
      .description(
        "Creates an asset that exists only in this wallet (for example a property or a private loan) and enables it for the wallet. Global assets cannot be created here."
      )
      .in[AssetData]
      .out[AssetView](Status.Created)
      .errors[WalletAssetLimitReached | IconNotFound]
      .validates(AssetBodyValidation.create)

  val updateAsset =
    Endpoint(RoutePattern.PUT / "api" / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .summary("Update a custom asset")
      .description(
        "Replaces the fields of a custom asset of this wallet. Global assets are read-only and the type of a used asset cannot change."
      )
      .in[AssetUpdate]
      .out[AssetView]
      .errors[AssetNotFound | GlobalAssetReadOnly | AssetTypeLocked | IconNotFound]
      .validates(AssetBodyValidation.update)

  val endpoints: List[ApiOperation] = List(
    listAssets.operation("listAssets", ApiLevel.Wallet),
    getAsset.operation("getAsset", ApiLevel.Wallet),
    createAsset.operation("createAsset", ApiLevel.Wallet),
    updateAsset.operation("updateAsset", ApiLevel.Wallet)
  )
}

object AssetsEndpoints extends AssetsEndpoints
