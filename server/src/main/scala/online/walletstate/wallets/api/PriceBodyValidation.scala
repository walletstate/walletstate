package online.walletstate.wallets.api

import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.common.validation.{Constraint, Rule, Validator}
import zio.prelude.Validation

import java.time.{Instant, LocalDate}
import scala.util.Try

object PriceBodyValidation {

  private def pass[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  private val assetOf: Constraint[String, AssetId] = new Constraint[String, AssetId] {
    val rules: List[Rule] = List(Rule.Pattern("id"))

    def validate(raw: String): Validation[Rule, AssetId] =
      AssetId.parse(raw.trim).fold(_ => Validation.fail(Rule.Pattern("id")), Validation.succeed(_))
  }

  private val instantOf: Constraint[String, Instant] = new Constraint[String, Instant] {
    val rules: List[Rule] = List(Rule.Pattern("instant"))

    def validate(raw: String): Validation[Rule, Instant] =
      Try(Instant.parse(raw.trim)).fold(_ => Validation.fail(Rule.Pattern("instant")), Validation.succeed(_))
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
      Validator.field("asset", (q: PriceQuery) => q.asset, assetOf),
      Validator(
        Validator.field("counter", (q: PriceQuery) => q.counter, Constraint.optional(assetOf)),
        Validator.field("source", (q: PriceQuery) => q.source, sourcesOf)
      )((_, _)),
      Validator.field("limit", (q: PriceQuery) => q.limit, limit),
      Validator.field("cursor", (q: PriceQuery) => q.cursor, cursor)
    ) { case (asset, (counter, sources), l, c) => PriceFilter(asset, counter, sources, PageRequest(l.getOrElse(PriceFilter.DefaultLimit), c)) }

  private val dateOf = Constraint.optional(LedgerFilterValidation.dateConstraint)

  private def day(raw: Option[String]): Option[LocalDate] = raw.flatMap(LedgerFilterValidation.dateConstraint.validate(_).toOption)

  /** Every violation of the series parameters, together. */
  val series: Validator[PriceSeriesQuery, PriceSeriesFilter] =
    Validator(
      Validator(
        Validator.field("asset", (q: PriceSeriesQuery) => q.asset, assetOf),
        Validator.field("counter", (q: PriceSeriesQuery) => q.counter, Constraint.optional(assetOf))
      )((_, _)),
      Validator.field("source", (q: PriceSeriesQuery) => q.source, sourcesOf),
      Validator(
        Validator.field("from", (q: PriceSeriesQuery) => q.from, dateOf),
        Validator.field("to", (q: PriceSeriesQuery) => q.to, dateOf)
      )((_, _))
    ) { case ((asset, counter), sources, (from, to)) => PriceSeriesFilter(asset, counter, sources, from, to) }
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
      Validator.eachValue(name, get, assetOf)
    )((_, found) => found.distinct)

  private val ends: Validator[AdminPriceQuery, (Option[Instant], Option[Instant])] =
    Validator(
      Validator.field("from", (q: AdminPriceQuery) => q.from, Constraint.optional(instantOf)),
      Validator.field("to", (q: AdminPriceQuery) => q.to, Constraint.optional(instantOf))
    )((_, _))

  private def parsed(raw: Option[String]): Option[Instant] = raw.flatMap(r => Try(Instant.parse(r.trim)).toOption)

  /** Every violation of the admin market price list parameters, together. */
  val adminList: Validator[AdminPriceQuery, MarketPriceFilter] =
    Validator(
      Validator(
        Validator.field("asset", (q: AdminPriceQuery) => q.asset, Constraint.optional(assetOf)),
        Validator.field("counter", (q: AdminPriceQuery) => q.counter, Constraint.optional(assetOf))
      )((_, _)),
      Validator(sides("base", _.base), sides("quote", _.quote))((_, _)),
      ends,
      Validator(
        Validator.field("limit", (q: AdminPriceQuery) => q.limit, limit),
        Validator.field("cursor", (q: AdminPriceQuery) => q.cursor, cursor)
      )((_, _))
    ) { case ((asset, counter), (bases, quotes), (from, to), (l, c)) =>
      MarketPriceFilter(asset, counter, bases, quotes, from, to, PageRequest(l.getOrElse(PriceFilter.DefaultLimit), c))
    }
      .ensure[AdminPriceQuery]("asset", Rule.Required)(q => q.counter.isEmpty || q.asset.isDefined)
      .ensure[AdminPriceQuery]("to", Rule.NotBefore("from"))(q =>
        (for { f <- parsed(q.from); t <- parsed(q.to) } yield !t.isBefore(f)).getOrElse(true)
      )
}
