package online.walletstate.wallets.analytics.http

import online.walletstate.wallets.entries.http.LedgerFilterQuery
import zio.schema.{DeriveSchema, Schema}

/** The comparison parameters of the totals: `compare=previous`, or `compareFrom` and `compareTo` together. */
final case class CompareQuery(compare: Option[String], compareFrom: Option[String], compareTo: Option[String])

object CompareQuery {
  given Schema[CompareQuery] = DeriveSchema.gen[CompareQuery]
}

/** Both inputs of `GET /api/analytics/categories`, as the validator reads them. */
final case class CategoriesQuery(filter: LedgerFilterQuery, compare: CompareQuery)
