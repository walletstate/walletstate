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
      .out[BondTerms]
      .errors[AssetNotFound | BondTermsNotFound]

  val setGlobalBondTerms =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .in[BondTermsBody]
      .out[BondTerms]
      .errors[AssetNotFound | BondAssetInvalid | BondFaceAssetInvalid | BondTermsAmountsInvalid]
      .validates(BondBodyValidation.terms)

  val removeGlobalBondTerms =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "assets" / AssetId.path("assetId") / "bond")
      .walletStateEndpoint(Tag)
      .out[Unit](Status.NoContent)
      .errors[AssetNotFound | BondTermsNotFound]

  val endpoints: List[ApiOperation] = List(
    getGlobalBondTerms.operation("getGlobalBondTerms", ApiLevel.Admin),
    setGlobalBondTerms.operation("setGlobalBondTerms", ApiLevel.Admin),
    removeGlobalBondTerms.operation("removeGlobalBondTerms", ApiLevel.Admin)
  )
}

object AdminBondsEndpoints extends AdminBondsEndpoints
