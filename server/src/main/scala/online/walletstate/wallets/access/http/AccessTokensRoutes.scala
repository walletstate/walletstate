package online.walletstate.wallets.access.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.access.service.AccessTokensService
import zio.http.*

final case class AccessTokensRoutes(tokens: AccessTokensService) extends WalletStateRoutes, AccessTokensEndpoints {

  override val userRoutes: Routes[UserContext, Response] = Routes(
    listAccessTokens.implement(_ => tokens.list),
    createAccessToken.implement { body =>
      for {
        data    <- AccessTokensValidation.create.validate(body)
        created <- tokens.create(data)
      } yield created
    },
    revokeAccessToken.implement(id => tokens.revoke(id))
  )
}
