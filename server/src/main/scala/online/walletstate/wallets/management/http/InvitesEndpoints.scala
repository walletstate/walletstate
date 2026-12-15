package online.walletstate.wallets.management.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.management.domain.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait InvitesEndpoints extends WalletStateEndpoints {
  private val Tag = "Wallets"

  val createInvite =
    Endpoint(RoutePattern.POST / "api" / "wallets" / "current" / "invites")
      .walletStateEndpoint(Tag)
      .summary("Create an invite code")
      .description(
        "Creates a one-time code, valid for 24 hours, with which another person can join this wallet as a Member."
      )
      .out[InviteView](Status.Created)

  val joinWallet =
    Endpoint(RoutePattern.POST / "api" / "wallets" / "join")
      .walletStateEndpoint(Tag)
      .in[JoinWallet]
      .out[Wallet]
      .setsAuthCookie
      .errors[InviteNotFound | InviteExpired | AlreadyWalletMember]
      .validates(InvitesValidation.join)

  val endpoints: List[ApiOperation] = List(
    createInvite.operation("createInvite", ApiLevel.Wallet),
    joinWallet.operation("joinWallet", ApiLevel.User)
  )
}

object InvitesEndpoints extends InvitesEndpoints
