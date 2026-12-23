package online.walletstate.wallets.analytics.http

import online.walletstate.wallets.api.LedgerFilterQuery
import zio.schema.{DeriveSchema, Schema}

/** The comparison parameters of the totals: `compare=previous`, or `compareFrom` and `compareTo` together. */
final case class CompareQuery(compare: Option[String], compareFrom: Option[String], compareTo: Option[String])

object CompareQuery {
  given Schema[CompareQuery] = DeriveSchema.gen[CompareQuery]
}

/** The currency the sums are converted into. */
final case class CurrencyQuery(in: Option[String])

object CurrencyQuery {
  given Schema[CurrencyQuery] = DeriveSchema.gen[CurrencyQuery]
}

/** The step and the currency of a series. */
final case class SeriesQuery(step: Option[String], in: Option[String])

object SeriesQuery {
  given Schema[SeriesQuery] = DeriveSchema.gen[SeriesQuery]
}

/** The period, the accounts and the price source of the net worth. */
final case class NetWorthQuery(
    period: Option[String],
    from: Option[String],
    to: Option[String],
    account: List[String],
    folder: List[String],
    prices: Option[String]
)

object NetWorthQuery {
  given Schema[NetWorthQuery] = DeriveSchema.gen[NetWorthQuery]
}

/** The inputs of `GET /api/analytics/categories`, as the validator reads them. */
final case class CategoriesQuery(filter: LedgerFilterQuery, compare: CompareQuery, currency: CurrencyQuery)

/** The inputs of `GET /api/analytics/income-expenses`. */
final case class IncomeExpensesRequest(filter: LedgerFilterQuery, series: SeriesQuery)

/** The inputs of `GET /api/analytics/net-worth`. */
final case class NetWorthRequest(query: NetWorthQuery, series: SeriesQuery)
