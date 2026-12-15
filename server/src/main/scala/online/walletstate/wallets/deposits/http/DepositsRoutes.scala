package online.walletstate.wallets.deposits.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.deposits.service.DepositsService
import zio.http.*

final case class DepositsRoutes(deposits: DepositsService) extends WalletStateRoutes, DepositsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    getDepositTerms.implement(deposits.get),
    setDepositTerms.implement { (id, body) =>
      for {
        data  <- DepositsValidation.terms.validate(body)
        terms <- deposits.set(id, data)
      } yield terms
    },
    removeDepositTerms.implement(deposits.remove),
    getDepositSchedule.implement { (id, query) =>
      for {
        until  <- DepositsValidation.schedule.validate(query)
        result <- deposits.schedule(id, until)
      } yield result
    },
    recordDepositAccrual.implement { (id, body) =>
      for {
        data   <- DepositsValidation.accrual.validate(body)
        period <- deposits.record(id, data)
      } yield period
    },
    listDeposits.implement(_ => deposits.overview)
  )
}
