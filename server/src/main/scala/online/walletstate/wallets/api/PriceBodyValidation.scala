package online.walletstate.wallets.api

import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.common.validation.{Constraint, Rule, Validator}
import zio.prelude.Validation

import java.time.{Instant, LocalDate}

object PriceBodyValidation {

  val price: Validator[PriceBody, PriceData] =
    Validator(
      Validator.pass[PriceBody, AssetId](_.base),
      Validator.pass[PriceBody, AssetId](_.quote),
      Validator.pass[PriceBody, Instant](_.at),
      Validator.field("value", (b: PriceBody) => b.value, PriceValue.constraint)
    )(PriceData.apply).ensure[PriceBody]("quote", Rule.Unique)(b => b.base != b.quote)

  private val limit  = Constraint.optional(Constraint.range(1, PriceFilter.MaxLimit))
  private val cursor = Constraint.optional(Cursor.constraint[PriceKey])

  // No chosen source means every source.
  private val sourcesOf: Constraint[List[String], Set[PriceSource]] = new Constraint[List[String], Set[PriceSource]] {
    private val byName = PriceSource.values.map(s => s.toString -> s).toMap
    private val known  = Rule.OneOf(PriceSource.values.toList.map(_.toString))

    val rules: List[Rule] = List(known)

    def validate(raw: List[String]): Validation[Rule, Set[PriceSource]] = {
      val names = raw.map(_.trim)
      if (!names.forall(byName.contains)) Validation.fail(known)
      else Validation.succeed(if (names.isEmpty) PriceSource.values.toSet else names.map(byName).toSet)
    }
  }

  val list: Validator[PriceQuery, PriceFilter] =
    Validator(
      Validator.field("asset", (q: PriceQuery) => q.asset, AssetId.constraint),
      Validator.field("counter", (q: PriceQuery) => q.counter, Constraint.optional(AssetId.constraint)),
      Validator.field("source", (q: PriceQuery) => q.source, sourcesOf),
      Validator.field("limit", (q: PriceQuery) => q.limit, limit),
      Validator.field("cursor", (q: PriceQuery) => q.cursor, cursor)
    )((asset, counter, sources, l, c) => PriceFilter(asset, counter, sources, PageRequest(l.getOrElse(PriceFilter.DefaultLimit), c)))

  private val dateOf = Constraint.optional(LedgerFilterValidation.dateConstraint)

  private def day(raw: Option[String]): Option[LocalDate] = raw.flatMap(LedgerFilterValidation.dateConstraint.validate(_).toOption)

  /** Every violation of the series parameters, together. */
  val series: Validator[PriceSeriesQuery, PriceSeriesFilter] =
    Validator(
      Validator.field("asset", (q: PriceSeriesQuery) => q.asset, AssetId.constraint),
      Validator.field("counter", (q: PriceSeriesQuery) => q.counter, Constraint.optional(AssetId.constraint)),
      Validator.field("source", (q: PriceSeriesQuery) => q.source, sourcesOf),
      Validator.field("from", (q: PriceSeriesQuery) => q.from, dateOf),
      Validator.field("to", (q: PriceSeriesQuery) => q.to, dateOf)
    )(PriceSeriesFilter.apply)
      .ensure[PriceSeriesQuery]("counter", Rule.Unique)(q =>
        (for { a <- AssetId.parse(q.asset.trim).toOption; c <- q.counter.flatMap(r => AssetId.parse(r.trim).toOption) } yield a != c)
          .getOrElse(true)
      )
      .ensure[PriceSeriesQuery]("to", Rule.NotBefore("from"))(q =>
        (for { f <- day(q.from); t <- day(q.to) } yield !t.isBefore(f)).getOrElse(true)
      )

  private def sides(name: String, get: AdminPriceQuery => List[String]): Validator[AdminPriceQuery, List[AssetId]] =
    Validator(
      Validator.field(name, (q: AdminPriceQuery) => get(q).map(_.trim).distinct, Constraint.size[String](maxLength = MarketPriceFilter.MaxSideIds)),
      Validator.eachValue(name, get, AssetId.constraint)
    )((_, found) => found.distinct)

  /** Every violation of the admin market price list parameters, together. */
  val adminList: Validator[AdminPriceQuery, MarketPriceFilter] =
    Validator(
      Validator.field("asset", (q: AdminPriceQuery) => q.asset, Constraint.optional(AssetId.constraint)),
      Validator.field("counter", (q: AdminPriceQuery) => q.counter, Constraint.optional(AssetId.constraint)),
      sides("base", _.base),
      sides("quote", _.quote),
      Validator.field("from", (q: AdminPriceQuery) => q.from, Constraint.optional(ApiInstants.constraint)),
      Validator.field("to", (q: AdminPriceQuery) => q.to, Constraint.optional(ApiInstants.constraint)),
      Validator.field("limit", (q: AdminPriceQuery) => q.limit, limit),
      Validator.field("cursor", (q: AdminPriceQuery) => q.cursor, cursor)
    ) { (asset, counter, bases, quotes, from, to, l, c) =>
      MarketPriceFilter(asset, counter, bases, quotes, from, to, PageRequest(l.getOrElse(PriceFilter.DefaultLimit), c))
    }
      .ensure[AdminPriceQuery]("asset", Rule.Required)(q => q.counter.isEmpty || q.asset.isDefined)
      .ensure[AdminPriceQuery]("to", Rule.NotBefore("from"))(q =>
        (for { f <- q.from.flatMap(ApiInstants.parsed); t <- q.to.flatMap(ApiInstants.parsed) } yield !t.isBefore(f)).getOrElse(true)
      )
}
