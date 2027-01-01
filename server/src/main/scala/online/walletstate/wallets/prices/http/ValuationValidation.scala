package online.walletstate.wallets.prices.http

import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.wallets.api.{ApiInstants, AssetId, PriceScope}
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** The query of `GET /api/valuation`. */
final case class ValuationQuery(at: Option[String], in: Option[String], prices: Option[String])

object ValuationQuery {
  given Schema[ValuationQuery] = DeriveSchema.gen[ValuationQuery]
}

/** A valid valuation request. */
final case class ValuationFilter(at: Option[Instant], in: Option[AssetId], prices: PriceScope)

object ValuationValidation {
  val query: Validator[ValuationQuery, ValuationFilter] =
    Validator(
      Validator.field("at", (q: ValuationQuery) => q.at, Constraint.optional(ApiInstants.constraint)),
      Validator.field("in", (q: ValuationQuery) => q.in, Constraint.optional(AssetId.constraint)),
      Validator.field("prices", (q: ValuationQuery) => q.prices, Constraint.optional(PriceScope.parameter))
    )((at, in, prices) => ValuationFilter(at, in, prices.getOrElse(PriceScope.All)))
}
