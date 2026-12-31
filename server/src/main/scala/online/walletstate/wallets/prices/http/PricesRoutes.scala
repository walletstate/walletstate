package online.walletstate.wallets.prices.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.{PriceBodyValidation, PriceView}
import online.walletstate.wallets.prices.service.PricesService
import zio.http.*

final case class PricesRoutes(prices: PricesService) extends WalletStateRoutes, PricesEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listPrices.implement { query =>
      for {
        filter <- PriceBodyValidation.list.validate(query)
        page   <- prices.list(filter)
      } yield page
    },
    getPriceSeries.implement { query =>
      for {
        filter <- PriceBodyValidation.series.validate(query)
        series <- prices.series(filter)
      } yield series
    },
    createPrice.implement { body =>
      for {
        data  <- PriceBodyValidation.price.validate(body)
        price <- prices.create(data)
      } yield PriceView.of(price)
    },
    updatePrice.implement { (id, body) =>
      for {
        data  <- PriceBodyValidation.price.validate(body)
        price <- prices.update(id, data)
      } yield PriceView.of(price)
    },
    deletePrice.implement(id => prices.delete(id))
  )
}
