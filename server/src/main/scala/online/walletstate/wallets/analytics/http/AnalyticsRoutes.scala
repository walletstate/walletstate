package online.walletstate.wallets.analytics.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.analytics.service.AnalyticsService
import zio.http.*

final case class AnalyticsRoutes(analytics: AnalyticsService) extends WalletStateRoutes, AnalyticsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    getCategoryTotals.implement { (filter, compare, currency) =>
      for {
        valid  <- AnalyticsValidation.categories.validate(CategoriesQuery(filter, compare, currency))
        result <- analytics.categories(valid._1, valid._2, valid._3)
      } yield result
    },
    getAccountTotals.implement { (filter, compare, currency) =>
      for {
        valid  <- AnalyticsValidation.categories.validate(CategoriesQuery(filter, compare, currency))
        result <- analytics.accounts(valid._1, valid._2, valid._3)
      } yield result
    },
    getSubjectTotals.implement { (filter, compare, currency) =>
      for {
        valid  <- AnalyticsValidation.categories.validate(CategoriesQuery(filter, compare, currency))
        result <- analytics.subjects(valid._1, valid._2, valid._3)
      } yield result
    },
    getPlacementTotals.implement { (filter, compare, currency) =>
      for {
        valid  <- AnalyticsValidation.categories.validate(CategoriesQuery(filter, compare, currency))
        result <- analytics.placements(valid._1, valid._2, valid._3)
      } yield result
    },
    getIncomeExpenses.implement { (filter, series) =>
      for {
        valid  <- AnalyticsValidation.incomeExpenses.validate(IncomeExpensesRequest(filter, series))
        result <- analytics.incomeExpenses(valid._1, valid._2, valid._3)
      } yield result
    },
    getNetWorth.implement { (query, series) =>
      for {
        valid  <- AnalyticsValidation.netWorth.validate(NetWorthRequest(query, series))
        result <- analytics.netWorth(valid._1, valid._2, valid._3)
      } yield result
    }
  )
}
