package online.walletstate.wallets.api

import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.common.validation.{Constraint, Rule, Validator}
import zio.prelude.Validation

import java.time.Instant

object PriceBodyValidation {

  private def pass[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  private val assetOf: Constraint[String, AssetId] = new Constraint[String, AssetId] {
    val rules: List[Rule] = List(Rule.Pattern("id"))

    def validate(raw: String): Validation[Rule, AssetId] =
      AssetId.parse(raw.trim).fold(_ => Validation.fail(Rule.Pattern("id")), Validation.succeed(_))
  }

  val price: Validator[PriceBody, PriceData] =
    Validator(
      pass[PriceBody, AssetId](_.base),
      pass[PriceBody, AssetId](_.quote),
      pass[PriceBody, Instant](_.at),
      Validator.field("value", (b: PriceBody) => b.value, PriceValue.constraint)
    )(PriceData.apply).ensure[PriceBody]("quote", Rule.Unique)(b => b.base != b.quote)

  private val limit  = Constraint.optional(Constraint.range(1, PriceFilter.MaxLimit))
  private val cursor = Constraint.optional(Cursor.constraint[PriceKey])

  val list: Validator[PriceQuery, PriceFilter] =
    Validator(
      Validator.field("asset", (q: PriceQuery) => q.asset, assetOf),
      Validator.field("counter", (q: PriceQuery) => q.counter, Constraint.optional(assetOf)),
      Validator.field("limit", (q: PriceQuery) => q.limit, limit),
      Validator.field("cursor", (q: PriceQuery) => q.cursor, cursor)
    )((asset, counter, l, c) => PriceFilter(asset, counter, PageRequest(l.getOrElse(PriceFilter.DefaultLimit), c)))
}
