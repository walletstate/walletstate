package online.walletstate.wallets.bonds.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.api.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait BondTermsEndpoints extends WalletStateEndpoints {
  private val Tag = "Bonds"

  val getBondTerms =
    Endpoint(RoutePattern.GET / "api" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .summary("Get the terms of a bond")
      .description(
        "Returns the face value, issue and maturity dates and coupons of a Bond asset. Fails if the asset has no terms."
      )
      .out[BondTerms]
      .errors[AssetNotFound | BondTermsNotFound]

  val setBondTerms =
    Endpoint(RoutePattern.PUT / "api" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .summary("Set the terms of a custom bond")
      .description(
        "Creates or replaces the terms of a custom Bond asset of this wallet. Global bonds are managed by administrators."
      )
      .in[BondTermsBody]
      .out[BondTerms]
      .errors[AssetNotFound | BondAssetInvalid | BondFaceAssetInvalid | BondTermsAmountsInvalid]
      .validates(BondBodyValidation.terms)

  val removeBondTerms =
    Endpoint(RoutePattern.DELETE / "api" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .summary("Remove the terms of a custom bond")
      .description(
        "Removes the terms of a custom Bond asset of this wallet."
      )
      .out[Unit](Status.NoContent)
      .errors[AssetNotFound | BondTermsNotFound]

  val endpoints: List[ApiOperation] = List(
    getBondTerms.operation("getBondTerms", ApiLevel.Wallet),
    setBondTerms.operation("setBondTerms", ApiLevel.Wallet),
    removeBondTerms.operation("removeBondTerms", ApiLevel.Wallet)
  )
}

object BondTermsEndpoints extends BondTermsEndpoints
