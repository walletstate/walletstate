package online.walletstate.wallets.prices.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.wallets.api.{AssetId, AssetNotFound, PriceScope}
import online.walletstate.wallets.prices.domain.{Valuation, ValuationAssetRequired}
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint
import zio.prelude.Validation
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant
import scala.util.Try

/** The query of `GET /api/valuation`. */
final case class ValuationQuery(at: Option[String], in: Option[String], prices: Option[String])

object ValuationQuery {
  given Schema[ValuationQuery] = DeriveSchema.gen[ValuationQuery]
}

/** A valid valuation request. */
final case class ValuationFilter(at: Option[Instant], in: Option[AssetId], prices: PriceScope)

object ValuationValidation {
  private val instant: Constraint[String, Instant] = new Constraint[String, Instant] {
    val rules: List[Rule] = List(Rule.Pattern("instant"))

    def validate(raw: String): Validation[Rule, Instant] =
      Try(Instant.parse(raw.trim)).fold(_ => Validation.fail(Rule.Pattern("instant")), Validation.succeed(_))
  }

  private val asset: Constraint[String, AssetId] = new Constraint[String, AssetId] {
    val rules: List[Rule] = List(Rule.Pattern("id"))

    def validate(raw: String): Validation[Rule, AssetId] =
      AssetId.parse(raw.trim).fold(_ => Validation.fail(Rule.Pattern("id")), Validation.succeed(_))
  }

  val query: Validator[ValuationQuery, ValuationFilter] =
    Validator(
      Validator.field("at", (q: ValuationQuery) => q.at, Constraint.optional(instant)),
      Validator.field("in", (q: ValuationQuery) => q.in, Constraint.optional(asset)),
      Validator.field("prices", (q: ValuationQuery) => q.prices, Constraint.optional(PriceScope.parameter))
    )((at, in, prices) => ValuationFilter(at, in, prices.getOrElse(PriceScope.All)))
}

trait ValuationEndpoints extends WalletStateEndpoints {
  private val Tag = "Prices"

  val getValuation =
    Endpoint(RoutePattern.GET / "api" / "valuation")
      .walletStateEndpoint(Tag)
      .summary("Value the wallet's balances")
      .description(
        "Converts the balances of balance-sheet accounts into one asset, as of now or a given instant, with the nearest earlier prices. Use the in parameter to choose the asset when the wallet has no reporting currency; amounts that cannot be converted are listed in unconverted. Each account also lists its assets, every balance other than zero with its value in the chosen asset, null when it cannot be converted. With prices=market (default all) a price between two global assets counts only when it is a market one, while custom assets keep their own; what that cannot value is valued by all prices, and the ids of those assets are listed in ownPriced, per account too."
      )
      .query(HttpCodec.query[ValuationQuery])
      .out[Valuation]
      .errors[ValuationAssetRequired | AssetNotFound]
      .validates(ValuationValidation.query)

  val endpoints: List[ApiOperation] = List(getValuation.operation("getValuation", ApiLevel.Wallet))
}

object ValuationEndpoints extends ValuationEndpoints
