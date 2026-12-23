package online.walletstate.wallets.prices.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.prices.service.ValuationService
import zio.http.*

final case class ValuationRoutes(valuation: ValuationService) extends WalletStateRoutes, ValuationEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    getValuation.implement { query =>
      for {
        filter <- ValuationValidation.query.validate(query)
        result <- valuation.valuation(filter.at, filter.in, filter.prices)
      } yield result
    }
  )
}
