package online.walletstate.wallets.analytics.http

import online.walletstate.wallets.api.{AssetNotFound, LedgerFilterQuery}
import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.analytics.domain.{
  AccountTotals,
  CategoryTotals,
  IncomeExpensesSeries,
  NetWorthSeries,
  PlacementTotals,
  SeriesTooLong,
  SubjectTotals
}
import online.walletstate.wallets.prices.domain.ValuationAssetRequired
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
        "Sums the postings on Income and Expense categories over a period, optionally filtered like listEntries, and compares them with a previous period. Amounts are decimal strings in each asset's units and each asset is listed on its own; with the in parameter each day's sums are converted into that asset at the prices of that day, and what has no price stays in its own asset."
      )
      .query(HttpCodec.query[LedgerFilterQuery])
      .query(HttpCodec.query[CompareQuery])
      .query(HttpCodec.query[CurrencyQuery])
      .out[CategoryTotals]
      .errors[AssetNotFound]
      .validates(AnalyticsValidation.categories)

  val getAccountTotals =
    Endpoint(RoutePattern.GET / "api" / "analytics" / "accounts")
      .walletStateEndpoint(Tag)
      .summary("Totals by account")
      .description(
        "Takes the sums of getCategoryTotals (same parameters, period, comparison and conversion) and assigns each counted posting to the account that paid it: the entry's own Asset, Liability or Equity account with the opposite sign, in the posting's asset first, then in any asset, then any of them. Rows have source Account (with the account), Several (more than one account paid) or None (no account of its own; account is null), the type Income or Expense, the asset and the amount in the ledger's sign. For the same parameters the rows add up to the totals by category."
      )
      .query(HttpCodec.query[LedgerFilterQuery])
      .query(HttpCodec.query[CompareQuery])
      .query(HttpCodec.query[CurrencyQuery])
      .out[AccountTotals]
      .errors[AssetNotFound]
      .validates(AnalyticsValidation.categories)

  val getSubjectTotals =
    Endpoint(RoutePattern.GET / "api" / "analytics" / "subjects")
      .walletStateEndpoint(Tag)
      .summary("Totals by subject")
      .description(
        "Takes the sums of getCategoryTotals (same parameters, period, comparison and conversion) and groups them by the subject of the counted posting itself; subject is null for postings without one. Rows have the type Income or Expense, the asset and the amount in the ledger's sign. For the same parameters the rows add up to the totals by category."
      )
      .query(HttpCodec.query[LedgerFilterQuery])
      .query(HttpCodec.query[CompareQuery])
      .query(HttpCodec.query[CurrencyQuery])
      .out[SubjectTotals]
      .errors[AssetNotFound]
      .validates(AnalyticsValidation.categories)

  val getPlacementTotals =
    Endpoint(RoutePattern.GET / "api" / "analytics" / "placements")
      .walletStateEndpoint(Tag)
      .summary("Money put into assets and on deposits")
      .description(
        "Takes the parameters of getCategoryTotals (same period, comparison and conversion) and sums what was paid for assets and put on deposit accounts. Rows have kind Asset (placed is the asset that is not a currency, bought or sold), SeveralAssets (several such assets in one entry) or Deposit (deposit is the account with deposit terms), and the asset and amount of the money, positive when paid or put on and negative when received or taken. A swap of one holding for another is counted in the asset given. Transfers and exchanges of currencies, opening balances and unsorted entries are not counted, and a filter with categories or their folders counts nothing."
      )
      .query(HttpCodec.query[LedgerFilterQuery])
      .query(HttpCodec.query[CompareQuery])
      .query(HttpCodec.query[CurrencyQuery])
      .out[PlacementTotals]
      .errors[AssetNotFound]
      .validates(AnalyticsValidation.categories)

  val getIncomeExpenses =
    Endpoint(RoutePattern.GET / "api" / "analytics" / "income-expenses")
      .walletStateEndpoint(Tag)
      .summary("Income and expenses over time")
      .description(
        "Returns income and expenses per day, week, month, quarter or year over a period, filtered like listEntries, in one asset (in, else the reporting currency); both are positive and refunds make them smaller. Each day's sums are converted at the prices of that day; what has no price is listed in unconverted, and a series of more than 400 points is refused."
      )
      .query(HttpCodec.query[LedgerFilterQuery])
      .query(HttpCodec.query[SeriesQuery])
      .out[IncomeExpensesSeries]
      .errors[SeriesTooLong | AssetNotFound | ValuationAssetRequired]
      .validates(AnalyticsValidation.incomeExpenses)

  val getNetWorth =
    Endpoint(RoutePattern.GET / "api" / "analytics" / "net-worth")
      .walletStateEndpoint(Tag)
      .summary("Net worth over time")
      .description(
        "Returns the value of the asset and liability accounts at the end of each day, week, month, quarter or year of a period, in one asset (in, else the reporting currency), optionally of chosen accounts and folders; the last point is today's valuation with the same prices. Amounts that have no price are listed in unconverted, and a series of more than 400 points is refused. With prices=market (default all) a price between two global assets counts only when it is a market one, while custom assets keep their own; what that cannot value is valued by all prices, and the ids of those assets are listed in ownPriced of each point and of opening."
      )
      .query(HttpCodec.query[NetWorthQuery])
      .query(HttpCodec.query[SeriesQuery])
      .out[NetWorthSeries]
      .errors[SeriesTooLong | AssetNotFound | ValuationAssetRequired]
      .validates(AnalyticsValidation.netWorth)

  val endpoints: List[ApiOperation] = List(
    getCategoryTotals.operation("getCategoryTotals", ApiLevel.Wallet),
    getAccountTotals.operation("getAccountTotals", ApiLevel.Wallet),
    getSubjectTotals.operation("getSubjectTotals", ApiLevel.Wallet),
    getPlacementTotals.operation("getPlacementTotals", ApiLevel.Wallet),
    getIncomeExpenses.operation("getIncomeExpenses", ApiLevel.Wallet),
    getNetWorth.operation("getNetWorth", ApiLevel.Wallet)
  )
}

object AnalyticsEndpoints extends AnalyticsEndpoints
