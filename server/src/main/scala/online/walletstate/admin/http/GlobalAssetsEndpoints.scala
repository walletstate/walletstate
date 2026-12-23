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
      .summary("Search the global assets")
      .description(
        "Lists the global assets, retired ones included unless includeRetired is false, by ticker, one page at a time; q matches a part of the ticker or name, or a whole identifier value, and type (repeatable) narrows to asset types. The asset ids of the other admin operations come from here."
      )
      .query(HttpCodec.query[GlobalAssetQuery])
      .out[Page[AssetView]]
      .validates(AssetBodyValidation.listGlobal)

  val createGlobalAsset =
    Endpoint(RoutePattern.POST / "api" / "admin" / "assets")
      .walletStateEndpoint(Tag)
      .summary("Create a global asset")
      .description(
        "Adds an asset that every wallet sees. Search listGlobalAssets first, retired assets included: a duplicate ticker or name is not refused, and an asset can only be retired, never deleted. It takes the type (Fiat, Crypto, Bond, Stock, Fund, Commodity, RealEstate or Other), ticker (no spaces), name, optional symbol, scale (decimal places, 0 to 18), identifiers as key and value pairs (for example iso4217 and the currency code) and the id of a global icon from listGlobalIcons. It is refused when another global asset, retired or not, already has one of the identifiers."
      )
      .in[AssetData]
      .out[AssetView](Status.Created)
      .errors[AssetIdentifierTaken | IconNotFound]
      .validates(AssetBodyValidation.create)

  val updateGlobalAsset =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .summary("Update a global asset")
      .description(
        "Replaces all fields of a global asset for every wallet, so send the current ones from listGlobalAssets with your changes (it returns identifiers as an object, here they are a list of key and value pairs): an omitted symbol, scale or icon is cleared and identifiers is the whole list. The type cannot change. isActive false retires the asset: no wallet can use it in new entries, those that already hold it included (recorded entries stay), it gets no new market price and price jobs skip it. Keep UAH and USD active with their iso4217 identifiers: whole price jobs and the conversion between assets depend on them."
      )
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
