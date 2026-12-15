package online.walletstate.admin.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.*
import zio.http.*

final case class AdminDistributionsRoutes(distributions: GlobalDistributions) extends WalletStateRoutes, AdminDistributionsEndpoints {

  override val adminRoutes: Routes[UserContext, Response] = Routes(
    getGlobalDistributions.implement(distributions.get),
    setGlobalDistributions.implement { (id, body) =>
      for {
        data   <- DistributionBodyValidation.distributions.validate(body)
        stored <- distributions.set(id, data)
      } yield stored
    },
    removeGlobalDistributions.implement(distributions.remove)
  )
}
