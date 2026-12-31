package online.walletstate.wallets.api

import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** The body of a create or update request of a manual or market price. */
final case class PriceBody(base: AssetId, quote: AssetId, at: Instant, value: String)

object PriceBody {
  given Schema[PriceBody] = DeriveSchema.gen[PriceBody]
}

/** The query of `GET /api/prices`. */
final case class PriceQuery(asset: String, counter: Option[String], source: List[String], limit: Option[Int], cursor: Option[String])

object PriceQuery {
  given Schema[PriceQuery] = DeriveSchema.gen[PriceQuery]
}

/** The query of `GET /api/prices/series`: `source` is repeated, `from` and `to` are local days of the wallet, both inclusive. */
final case class PriceSeriesQuery(asset: String, counter: Option[String], source: List[String], from: Option[String], to: Option[String])

object PriceSeriesQuery {
  given Schema[PriceSeriesQuery] = DeriveSchema.gen[PriceSeriesQuery]
}

/**
 * The query of `GET /api/admin/prices`: `base` and `quote` are repeated, `from` and `to` bound the instant of a price as `[from, to)`, both ISO-8601
 * instants.
 */
final case class AdminPriceQuery(
    asset: Option[String],
    counter: Option[String],
    base: List[String],
    quote: List[String],
    from: Option[String],
    to: Option[String],
    limit: Option[Int],
    cursor: Option[String]
)

object AdminPriceQuery {
  given Schema[AdminPriceQuery] = DeriveSchema.gen[AdminPriceQuery]
}
