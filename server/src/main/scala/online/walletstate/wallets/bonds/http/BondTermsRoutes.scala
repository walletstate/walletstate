package online.walletstate.wallets.bonds.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.BondBodyValidation
import online.walletstate.wallets.bonds.service.BondTermsService
import zio.http.*

final case class BondTermsRoutes(bonds: BondTermsService) extends WalletStateRoutes, BondTermsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    getBondTerms.implement(bonds.get),
    setBondTerms.implement { (id, body) =>
      for {
        data  <- BondBodyValidation.terms.validate(body)
        terms <- bonds.set(id, data)
      } yield terms
    },
    removeBondTerms.implement(bonds.remove)
  )
}
