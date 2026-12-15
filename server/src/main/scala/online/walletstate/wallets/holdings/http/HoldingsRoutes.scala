package online.walletstate.wallets.holdings.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.holdings.service.HoldingsService
import zio.http.*

final case class HoldingsRoutes(holdings: HoldingsService) extends WalletStateRoutes, HoldingsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    getHoldingSettings.implement(holdings.get),
    setHoldingSettings.implement { (id, body) =>
      for {
        data     <- HoldingsValidation.settings.validate(body)
        settings <- holdings.set(id, data)
      } yield settings
    },
    removeHoldingSettings.implement(holdings.remove),
    getHoldingSchedule.implement(holdings.schedule),
    recordHoldingPayment.implement { (id, body) =>
      for {
        data    <- HoldingsValidation.payment.validate(body)
        payment <- holdings.record(id, data)
      } yield payment
    },
    linkHoldingPayment.implement { (id, body) =>
      for {
        data <- HoldingsValidation.link.validate(body)
        part <- holdings.link(id, data)
      } yield part
    },
    skipHoldingPayment.implement { (id, body) =>
      for {
        key  <- HoldingsValidation.partKey.validate(body)
        part <- holdings.skip(id, key)
      } yield part
    },
    reopenHoldingPayment.implement { (id, body) =>
      for {
        key  <- HoldingsValidation.partKey.validate(body)
        part <- holdings.reopen(id, key)
      } yield part
    },
    getHoldingLinkCandidates.implement { (id, query) =>
      for {
        filter     <- HoldingsValidation.candidates.validate(query)
        candidates <- holdings.candidates(id, filter.key, filter.search)
      } yield candidates
    },
    listHoldings.implement(_ => holdings.overview)
  )
}
