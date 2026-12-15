package online.walletstate.wallets.analytics.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.analytics.domain.CategoryTotals
import online.walletstate.wallets.entries.http.LedgerFilterQuery
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait AnalyticsEndpoints extends WalletStateEndpoints {
  private val Tag = "Analytics"

  val getCategoryTotals =
    Endpoint(RoutePattern.GET / "api" / "analytics" / "categories")
      .walletStateEndpoint(Tag)
      .summary("Totals by category")
      .description(
        "Sums the postings on Income and Expense categories over a period, optionally filtered like listEntries, and compares them with a previous period. Amounts are decimal strings in each asset's units, converted to the reporting currency when the wallet has one."
      )
      .query(HttpCodec.query[LedgerFilterQuery])
      .query(HttpCodec.query[CompareQuery])
      .out[CategoryTotals]
      .validates(AnalyticsValidation.categories)

  val endpoints: List[ApiOperation] = List(getCategoryTotals.operation("getCategoryTotals", ApiLevel.Wallet))
}

object AnalyticsEndpoints extends AnalyticsEndpoints
