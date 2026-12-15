package online.walletstate.admin.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.*
import zio.http.*

final case class AdminBondsRoutes(bonds: GlobalBondTerms) extends WalletStateRoutes, AdminBondsEndpoints {

  override val adminRoutes: Routes[UserContext, Response] = Routes(
    getGlobalBondTerms.implement(bonds.get),
    setGlobalBondTerms.implement { (id, body) =>
      for {
        data  <- BondBodyValidation.terms.validate(body)
        terms <- bonds.set(id, data)
      } yield terms
    },
    removeGlobalBondTerms.implement(bonds.remove)
  )
}
