package online.walletstate.wallets.access.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.{ApiLevel, ApiOperation, WalletStateEndpoints}
import online.walletstate.wallets.access.domain.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait AccessTokensEndpoints extends WalletStateEndpoints {
  private val Tag = "AccessTokens"

  val listAccessTokens =
    Endpoint(RoutePattern.GET / "api" / "access-tokens")
      .walletStateEndpoint(Tag)
      .summary("List the caller's access tokens")
      .description(
        "Returns the personal access tokens of the signed-in user for all their wallets and for the global data, newest first. A secret is never part of the list."
      )
      .out[List[AccessTokenView]]

  val createAccessToken =
    Endpoint(RoutePattern.POST / "api" / "access-tokens")
      .walletStateEndpoint(Tag)
      .summary("Create an access token")
      .description(
        "Creates a token for AI assistants (MCP), bound to one wallet of the caller or, for an administrator, to the global data, read-only or read-write, with an optional expiry in days (30, 90 or 365). The secret is returned only in this response."
      )
      .in[CreateAccessToken]
      .out[CreatedAccessToken](Status.Created)
      .errors[AccessTokenWalletNotFound | AccessTokenAdminRequired | AccessTokenLimitReached]
      .validates(AccessTokensValidation.create)

  val revokeAccessToken =
    Endpoint(RoutePattern.DELETE / "api" / "access-tokens" / AccessTokenId.path("tokenId"))
      .walletStateEndpoint(Tag)
      .summary("Revoke an access token")
      .description(
        "Deletes one of the caller's tokens; it stops working at once."
      )
      .out[Unit](Status.NoContent)
      .errors[AccessTokenNotFound]

  val endpoints: List[ApiOperation] = List(
    listAccessTokens.operation("listAccessTokens", ApiLevel.User),
    createAccessToken.operation("createAccessToken", ApiLevel.User),
    revokeAccessToken.operation("revokeAccessToken", ApiLevel.User)
  )
}

object AccessTokensEndpoints extends AccessTokensEndpoints
