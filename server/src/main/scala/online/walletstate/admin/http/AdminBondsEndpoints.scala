package online.walletstate.admin.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.api.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait AdminBondsEndpoints extends WalletStateEndpoints {
  private val Tag = "Admin"

  val getGlobalBondTerms =
    Endpoint(RoutePattern.GET / "api" / "admin" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .summary("Get the terms of a global bond")
      .description(
        "Returns the face value and coupons per unit of the bond, as amounts of the face asset, with the issue and maturity dates. It fails when the global asset has no terms; asset ids come from listGlobalAssets."
      )
      .out[BondTerms]
      .errors[AssetNotFound | BondTermsNotFound]

  val setGlobalBondTerms =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .summary("Set the terms of a global bond")
      .description(
        "Creates or replaces for every wallet the whole terms of a global Bond asset: faceValue and coupon amounts per unit as positive decimal strings in faceAsset (an active global asset that is not a bond), issuedOn before maturesOn (yyyy-MM-dd) and at most 400 coupons with distinct dates after issuedOn and not after maturesOn. The coupon and redemption schedules of holdings and the BondAccrual prices are computed from them; prices already stored do not change until startPriceRun runs BondAccrual over their dates. Wallets match recorded payments by date: after a past coupon or maturity date moves, the payment is due again next to the recorded one, so move past dates only to correct a mistake. faceValue has at most the face asset's decimal places (2 if unset) and a coupon at most 8 or those, whichever is more."
      )
      .in[BondTermsBody]
      .out[BondTerms]
      .errors[AssetNotFound | BondAssetInvalid | BondFaceAssetInvalid | BondTermsAmountsInvalid]
      .validates(BondBodyValidation.terms)

  val removeGlobalBondTerms =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .summary("Remove the terms of a global bond")
      .description(
        "Deletes the terms of a global bond for every wallet, so its holdings no longer get coupon and redemption schedules and BondAccrual cannot price it. Entries already recorded in wallets are not changed."
      )
      .out[Unit](Status.NoContent)
      .errors[AssetNotFound | BondTermsNotFound]

  val endpoints: List[ApiOperation] = List(
    getGlobalBondTerms.operation("getGlobalBondTerms", ApiLevel.Admin),
    setGlobalBondTerms.operation("setGlobalBondTerms", ApiLevel.Admin),
    removeGlobalBondTerms.operation("removeGlobalBondTerms", ApiLevel.Admin)
  )
}

object AdminBondsEndpoints extends AdminBondsEndpoints
