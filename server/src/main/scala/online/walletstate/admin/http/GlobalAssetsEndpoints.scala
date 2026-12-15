package online.walletstate.admin.http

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

trait GlobalAssetsEndpoints extends WalletStateEndpoints {
  private val Tag = "Admin"

  val listGlobalAssets =
    Endpoint(RoutePattern.GET / "api" / "admin" / "assets")
      .walletStateEndpoint(Tag)
      .query(HttpCodec.query[GlobalAssetQuery])
      .out[Page[AssetView]]
      .validates(AssetBodyValidation.listGlobal)

  val createGlobalAsset =
    Endpoint(RoutePattern.POST / "api" / "admin" / "assets")
      .walletStateEndpoint(Tag)
      .in[AssetData]
      .out[AssetView](Status.Created)
      .errors[AssetIdentifierTaken | IconNotFound]
      .validates(AssetBodyValidation.create)

  val updateGlobalAsset =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .in[AssetUpdate]
      .out[AssetView]
      .errors[AssetNotFound | AssetTypeLocked | AssetIdentifierTaken | IconNotFound]
      .validates(AssetBodyValidation.update)

  val endpoints: List[ApiOperation] = List(
    listGlobalAssets.operation("listGlobalAssets", ApiLevel.Admin),
    createGlobalAsset.operation("createGlobalAsset", ApiLevel.Admin),
    updateGlobalAsset.operation("updateGlobalAsset", ApiLevel.Admin)
  )
}

object GlobalAssetsEndpoints extends GlobalAssetsEndpoints
