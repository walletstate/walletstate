package online.walletstate.admin.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.paging.Page
import online.walletstate.wallets.api.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait AdminPricesEndpoints extends WalletStateEndpoints {
  private val Tag = "Admin"

  val listMarketPrices =
    Endpoint(RoutePattern.GET / "api" / "admin" / "prices")
      .walletStateEndpoint(Tag)
      .query(HttpCodec.query[AdminPriceQuery])
      .out[Page[PriceView]]
      .errors[AssetNotFound]
      .validates(PriceBodyValidation.adminList)

  val createMarketPrice =
    Endpoint(RoutePattern.POST / "api" / "admin" / "prices")
      .walletStateEndpoint(Tag)
      .in[PriceBody]
      .out[PriceView](Status.Created)
      .errors[PriceAssetNotGlobal | PriceTaken]
      .validates(PriceBodyValidation.price)

  val updateMarketPrice =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "prices" / PriceId.path("priceId"))
      .walletStateEndpoint(Tag)
      .in[PriceBody]
      .out[PriceView]
      .errors[PriceNotFound | PriceAssetNotGlobal | PriceTaken]
      .validates(PriceBodyValidation.price)

  val deleteMarketPrice =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "prices" / PriceId.path("priceId"))
      .walletStateEndpoint(Tag)
      .out[Unit](Status.NoContent)
      .errors[PriceNotFound]

  val endpoints: List[ApiOperation] = List(
    listMarketPrices.operation("listMarketPrices", ApiLevel.Admin),
    createMarketPrice.operation("createMarketPrice", ApiLevel.Admin),
    updateMarketPrice.operation("updateMarketPrice", ApiLevel.Admin),
    deleteMarketPrice.operation("deleteMarketPrice", ApiLevel.Admin)
  )
}

object AdminPricesEndpoints extends AdminPricesEndpoints
