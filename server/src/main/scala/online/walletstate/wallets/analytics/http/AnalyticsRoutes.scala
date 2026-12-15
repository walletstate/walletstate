package online.walletstate.wallets.analytics.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.analytics.service.AnalyticsService
import zio.http.*

final case class AnalyticsRoutes(analytics: AnalyticsService) extends WalletStateRoutes, AnalyticsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    getCategoryTotals.implement { (filter, compare) =>
      for {
        valid  <- AnalyticsValidation.categories.validate(CategoriesQuery(filter, compare))
        result <- analytics.categories(valid._1, valid._2)
      } yield result
    }
  )
}
