package online.walletstate.admin.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.*
import zio.http.*

final case class AdminPricesRoutes(marketPrices: MarketPrices) extends WalletStateRoutes, AdminPricesEndpoints {

  override val adminRoutes: Routes[UserContext, Response] = Routes(
    listMarketPrices.implement { query =>
      for {
        filter <- PriceBodyValidation.adminList.validate(query)
        page   <- marketPrices.list(filter)
      } yield page
    },
    createMarketPrice.implement { body =>
      for {
        data  <- PriceBodyValidation.price.validate(body)
        price <- marketPrices.create(data)
      } yield PriceView.of(price)
    },
    updateMarketPrice.implement { (id, body) =>
      for {
        data  <- PriceBodyValidation.price.validate(body)
        price <- marketPrices.update(id, data)
      } yield PriceView.of(price)
    },
    deleteMarketPrice.implement(id => marketPrices.delete(id))
  )
}
