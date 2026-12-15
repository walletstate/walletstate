package online.walletstate.wallets.distributions.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.DistributionBodyValidation
import online.walletstate.wallets.distributions.service.DistributionsService
import zio.http.*

final case class DistributionsRoutes(distributions: DistributionsService) extends WalletStateRoutes, DistributionsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    getDistributions.implement(distributions.get),
    setDistributions.implement { (id, body) =>
      for {
        data   <- DistributionBodyValidation.distributions.validate(body)
        stored <- distributions.set(id, data)
      } yield stored
    },
    removeDistributions.implement(distributions.remove)
  )
}
