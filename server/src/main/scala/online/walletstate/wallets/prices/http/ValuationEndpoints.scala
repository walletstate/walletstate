package online.walletstate.wallets.prices.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.api.{AssetId, AssetNotFound}
import online.walletstate.wallets.prices.domain.{Valuation, ValuationAssetRequired}
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint
import zio.schema.Schema

trait ValuationEndpoints extends WalletStateEndpoints {
  private val Tag = "Prices"

  val getValuation =
    Endpoint(RoutePattern.GET / "api" / "valuation")
      .walletStateEndpoint(Tag)
      .summary("Value the wallet's balances")
      .description(
        "Converts the balances of balance-sheet accounts into one asset, as of now or a given instant, with the nearest earlier prices. Use the in parameter to choose the asset when the wallet has no reporting currency; amounts that cannot be converted are listed in unconverted. Each account also lists its assets, every balance other than zero with its value in the chosen asset, null when it cannot be converted. With prices=market (default all) a price between two global assets counts only when it is a market one, while custom assets keep their own; what that cannot value is valued by all prices, and the ids of those assets are listed in ownPriced, per account too."
      )
      .query(HttpCodec.query[ValuationQuery])
      .out[Valuation]
      .errors[ValuationAssetRequired | AssetNotFound]
      .validates(ValuationValidation.query)

  val endpoints: List[ApiOperation] = List(getValuation.operation("getValuation", ApiLevel.Wallet))
}

object ValuationEndpoints extends ValuationEndpoints
