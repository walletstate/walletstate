package online.walletstate.wallets.prices.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.paging.Page
import online.walletstate.wallets.api.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait PricesEndpoints extends WalletStateEndpoints {
  private val Tag = "Prices"

  val listPrices =
    Endpoint(RoutePattern.GET / "api" / "prices")
      .walletStateEndpoint(Tag)
      .summary("List prices of an asset")
      .description(
        "Returns the prices of an asset (the asset parameter), optionally against one counter asset, newest first, one page at a time: global market prices, the wallet's manual prices and prices derived from its exchanges."
      )
      .query(HttpCodec.query[PriceQuery])
      .out[Page[PriceView]]
      .errors[AssetNotFound]
      .validates(PriceBodyValidation.list)

  val createPrice =
    Endpoint(RoutePattern.POST / "api" / "prices")
      .walletStateEndpoint(Tag)
      .summary("Record a manual price")
      .description(
        "Adds the wallet's own price of an asset in a quote asset at a given time. Both assets must be enabled in the wallet."
      )
      .in[PriceBody]
      .out[PriceView](Status.Created)
      .errors[PriceAssetNotEnabled | PriceTaken]
      .validates(PriceBodyValidation.price)

  val updatePrice =
    Endpoint(RoutePattern.PUT / "api" / "prices" / PriceId.path("priceId"))
      .walletStateEndpoint(Tag)
      .summary("Update a manual price")
      .description(
        "Replaces a manual price of the wallet. Market prices cannot be changed here."
      )
      .in[PriceBody]
      .out[PriceView]
      .errors[PriceNotFound | PriceAssetNotEnabled | PriceTaken]
      .validates(PriceBodyValidation.price)

  val deletePrice =
    Endpoint(RoutePattern.DELETE / "api" / "prices" / PriceId.path("priceId"))
      .walletStateEndpoint(Tag)
      .summary("Delete a manual price")
      .description(
        "Deletes a manual price of the wallet."
      )
      .out[Unit](Status.NoContent)
      .errors[PriceNotFound]

  val endpoints: List[ApiOperation] = List(
    listPrices.operation("listPrices", ApiLevel.Wallet),
    createPrice.operation("createPrice", ApiLevel.Wallet),
    updatePrice.operation("updatePrice", ApiLevel.Wallet),
    deletePrice.operation("deletePrice", ApiLevel.Wallet)
  )
}

object PricesEndpoints extends PricesEndpoints
