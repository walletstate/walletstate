package online.walletstate.admin.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.api.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait AdminDistributionsEndpoints extends WalletStateEndpoints {
  private val Tag = "Admin"

  val getGlobalDistributions =
    Endpoint(RoutePattern.GET / "api" / "admin" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .out[Distributions]
      .errors[AssetNotFound | DistributionsNotFound]

  val setGlobalDistributions =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .in[DistributionsBody]
      .out[Distributions]
      .errors[AssetNotFound | DistributionsAssetInvalid | DistributionPaymentAssetInvalid | DistributionsAmountsInvalid]
      .validates(DistributionBodyValidation.distributions)

  val removeGlobalDistributions =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .out[Unit](Status.NoContent)
      .errors[AssetNotFound | DistributionsNotFound]

  val endpoints: List[ApiOperation] = List(
    getGlobalDistributions.operation("getGlobalDistributions", ApiLevel.Admin),
    setGlobalDistributions.operation("setGlobalDistributions", ApiLevel.Admin),
    removeGlobalDistributions.operation("removeGlobalDistributions", ApiLevel.Admin)
  )
}

object AdminDistributionsEndpoints extends AdminDistributionsEndpoints
