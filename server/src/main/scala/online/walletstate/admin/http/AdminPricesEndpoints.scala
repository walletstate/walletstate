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
      .summary("List the global market prices")
      .description(
        "Lists the market prices that every wallet sees, newest first, one page at a time, without the wallets' own prices; filter by asset (either side, optionally against counter), by repeated base and quote asset ids, and by ISO-8601 instants from (included) and to (excluded). Asset ids come from listGlobalAssets."
      )
      .query(HttpCodec.query[AdminPriceQuery])
      .out[Page[PriceView]]
      .errors[AssetNotFound]
      .validates(PriceBodyValidation.adminList)

  val createMarketPrice =
    Endpoint(RoutePattern.POST / "api" / "admin" / "prices")
      .walletStateEndpoint(Tag)
      .summary("Add a market price")
      .description(
        "Adds a price that every wallet sees: value, a positive decimal string, is how many units of the quote asset one unit of the base asset is worth at the instant at (ISO-8601). Both must be different active global assets (ids from listGlobalAssets), and one pair has one price per instant."
      )
      .in[PriceBody]
      .out[PriceView](Status.Created)
      .errors[PriceAssetNotGlobal | PriceTaken]
      .validates(PriceBodyValidation.price)

  val updateMarketPrice =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "prices" / PriceId.path("priceId"))
      .walletStateEndpoint(Tag)
      .summary("Correct a market price")
      .description(
        "Replaces base, quote, at and value (units of quote per unit of base, as a decimal string) of a market price for every wallet; the id comes from listMarketPrices. A later price job run that loads the same pair and instant overwrites the value."
      )
      .in[PriceBody]
      .out[PriceView]
      .errors[PriceNotFound | PriceAssetNotGlobal | PriceTaken]
      .validates(PriceBodyValidation.price)

  val deleteMarketPrice =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "prices" / PriceId.path("priceId"))
      .walletStateEndpoint(Tag)
      .summary("Delete a market price")
      .description(
        "Removes a market price for every wallet; the id comes from listMarketPrices. A later price job run that loads the same pair and instant adds it again."
      )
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
