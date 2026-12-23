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
      .summary("Get the distributions of a global fund or stock")
      .description(
        "Returns the payment frequency and the announced payments per unit by pay date: payDate, optional recordDate, amount as a decimal string and the asset it is paid in. It fails when none are set; asset ids come from listGlobalAssets."
      )
      .out[Distributions]
      .errors[AssetNotFound | DistributionsNotFound]

  val setGlobalDistributions =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .summary("Set the distributions of a global fund or stock")
      .description(
        "Replaces for every wallet the frequency (Monthly, Quarterly, SemiAnnual, Annual or Irregular) and the whole list of at most 600 announced payments of a global Fund or Stock asset, so send the ones to keep too: amount per unit as a positive decimal string, paid in an active global asset that is not a bond, fund or stock, on distinct pay dates, to the holders at the end of recordDate (not after payDate; the day before payDate when omitted). Wallets forecast 12 months ahead from the last payment by the frequency, except for Irregular. They match recorded payments by pay date: after a past payDate moves, the payment is due again next to the recorded one, so move past dates only to correct a mistake."
      )
      .in[DistributionsBody]
      .out[Distributions]
      .errors[AssetNotFound | DistributionsAssetInvalid | DistributionPaymentAssetInvalid | DistributionsAmountsInvalid]
      .validates(DistributionBodyValidation.distributions)

  val removeGlobalDistributions =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "assets" / AssetId.path("assetId") / "distributions")
      .walletStateEndpoint(Tag)
      .summary("Remove the distributions of a global fund or stock")
      .description(
        "Deletes all announced payments of a global fund or stock for every wallet, so holdings no longer get them or their forecast. Entries already recorded in wallets are not changed."
      )
      .out[Unit](Status.NoContent)
      .errors[AssetNotFound | DistributionsNotFound]

  val endpoints: List[ApiOperation] = List(
    getGlobalDistributions.operation("getGlobalDistributions", ApiLevel.Admin),
    setGlobalDistributions.operation("setGlobalDistributions", ApiLevel.Admin),
    removeGlobalDistributions.operation("removeGlobalDistributions", ApiLevel.Admin)
  )
}

object AdminDistributionsEndpoints extends AdminDistributionsEndpoints
