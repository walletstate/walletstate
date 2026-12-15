package online.walletstate.wallets.api

import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** The body of a create or update request of a manual or market price. */
final case class PriceBody(base: AssetId, quote: AssetId, at: Instant, value: String)

object PriceBody {
  given Schema[PriceBody] = DeriveSchema.gen[PriceBody]
}

/** The query of `GET /api/prices` and `GET /api/admin/prices`. */
final case class PriceQuery(asset: String, counter: Option[String], limit: Option[Int], cursor: Option[String])

object PriceQuery {
  given Schema[PriceQuery] = DeriveSchema.gen[PriceQuery]
}
