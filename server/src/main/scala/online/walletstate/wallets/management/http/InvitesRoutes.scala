package online.walletstate.wallets.management.http

import online.walletstate.auth.AuthCookies
import online.walletstate.common.context.{UserContext, WalletContext}
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.management.domain.InviteView
import online.walletstate.wallets.management.service.InvitesService
import zio.*
import zio.http.*

final case class InvitesRoutes(invites: InvitesService) extends WalletStateRoutes, InvitesEndpoints {

  override val userRoutes: Routes[UserContext, Response] = Routes(
    joinWallet.implement { (body, proto) =>
      for {
        code     <- InvitesValidation.join.validate(body)
        entered  <- invites.join(code)
        response <- AuthCookies.withCookie(proto)(entered.wallet, entered.token)
      } yield response
    }
  )

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    createInvite.implement(_ => invites.create.map(InviteView.of))
  )
}
