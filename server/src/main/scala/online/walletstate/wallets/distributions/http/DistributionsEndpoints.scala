package online.walletstate.wallets.distributions.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.api.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait DistributionsEndpoints extends WalletStateEndpoints {
  private val Tag = "Distributions"

  val getDistributions =
    Endpoint(RoutePattern.GET / "api" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .summary("Get the distributions of a fund or stock")
      .description(
        "Returns the payment frequency and the dated payments per unit of a Fund or Stock asset. Fails if none are announced."
      )
      .out[Distributions]
      .errors[AssetNotFound | DistributionsNotFound]

  val setDistributions =
    Endpoint(RoutePattern.PUT / "api" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .summary("Set the distributions of a custom asset")
      .description(
        "Creates or replaces the announced payments of a custom Fund or Stock asset of this wallet."
      )
      .in[DistributionsBody]
      .out[Distributions]
      .errors[AssetNotFound | DistributionsAssetInvalid | DistributionPaymentAssetInvalid | DistributionsAmountsInvalid]
      .validates(DistributionBodyValidation.distributions)

  val removeDistributions =
    Endpoint(RoutePattern.DELETE / "api" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .summary("Remove the distributions of a custom asset")
      .description(
        "Removes the announced payments of a custom Fund or Stock asset of this wallet."
      )
      .out[Unit](Status.NoContent)
      .errors[AssetNotFound | DistributionsNotFound]

  val endpoints: List[ApiOperation] = List(
    getDistributions.operation("getDistributions", ApiLevel.Wallet),
    setDistributions.operation("setDistributions", ApiLevel.Wallet),
    removeDistributions.operation("removeDistributions", ApiLevel.Wallet)
  )
}

object DistributionsEndpoints extends DistributionsEndpoints
