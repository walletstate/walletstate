package online.walletstate.wallets.entries.http

import online.walletstate.common.ids.IdCompanion
import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import online.walletstate.common.values.{TagFilter, TagKey, TagValue}

import online.walletstate.wallets.api.{AccountId, AssetId, EntryKind}
import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.folders.domain.FolderId
import online.walletstate.wallets.subjects.domain.SubjectId
import zio.prelude.Validation
import zio.schema.{DeriveSchema, Schema}

import java.time.LocalDate
import scala.util.Try

/** The ledger filter as query parameters; the repeated ones are lists. */
final case class LedgerFilterQuery(
    q: Option[String],
    period: Option[String],
    from: Option[String],
    to: Option[String],
    kind: List[String],
    account: List[String],
    category: List[String],
    asset: List[String],
    subject: List[String],
    folder: List[String],
    tag: List[String],
    amountMin: Option[String],
    amountMax: Option[String]
)

object LedgerFilterQuery {
  given Schema[LedgerFilterQuery] = DeriveSchema.gen[LedgerFilterQuery]
}

object LedgerFilterValidation {

  private val YearFirst = raw"\d{4}-\d{2}-\d{2}".r

  // YYYY-MM-DD with a four-digit year: LocalDate accepts years far beyond what the period arithmetic and the database hold.
  private def strictDate(raw: String): Option[LocalDate] =
    Option(raw.trim).filter(YearFirst.matches).flatMap(r => Try(LocalDate.parse(r)).toOption)

  private def date(raw: Option[String]): Option[LocalDate] = raw.flatMap(strictDate)

  val dateConstraint: Constraint[String, LocalDate] = new Constraint[String, LocalDate] {
    private val Date = Rule.Pattern("date")

    val rules: List[Rule] = List(Date)

    def validate(raw: String): Validation[Rule, LocalDate] = strictDate(raw).fold(Validation.fail(Date))(Validation.succeed(_))
  }

  private def splitTag(raw: String): (String, Option[String]) =
    raw.indexOf('=') match {
      case -1 => (raw, None)
      case i  => (raw.substring(0, i), Some(raw.substring(i + 1)))
    }

  private val tagConstraint: Constraint[String, TagFilter] = new Constraint[String, TagFilter] {
    val rules: List[Rule] = (TagKey.constraint.rules ++ TagValue.constraint.rules).distinct

    def validate(raw: String): Validation[Rule, TagFilter] = {
      val (key, value) = splitTag(raw)
      Validation.validateWith(TagKey.constraint.validate(key), Constraint.optional(TagValue.constraint).validate(value))(TagFilter.apply)
    }
  }

  // The violations of the values are reported under the parameter's own name, once each, so a repeated parameter is named as written.
  private def values[T](
      name: String,
      get: LedgerFilterQuery => List[String],
      constraint: Constraint[String, T]
  ): Validator[LedgerFilterQuery, List[T]] =
    Validator(
      constraint.rules.map(FieldViolation(name, _)),
      in => {
        val results = get(in).map(constraint.validate)
        val failed  = results.flatMap(_.toEither.left.toOption.toList.flatMap(_.toList)).distinct
        if (failed.nonEmpty) Validation.validateAll(failed.map(rule => Validation.fail(FieldViolation(name, rule)))).as(Nil)
        else Validation.succeed(results.flatMap(_.toOption).distinct)
      }
    )

  private def ids[T](
      name: String,
      get: LedgerFilterQuery => List[String],
      constraint: Constraint[String, T],
      max: Int
  ): Validator[LedgerFilterQuery, List[T]] =
    Validator(
      Validator.field(name, get, Constraint.size[String](maxLength = max)),
      values(name, get, constraint)
    )((_, found) => found)

  private val period: Validator[LedgerFilterQuery, Option[LedgerPeriod]] =
    Validator(
      Validator.field("period", (q: LedgerFilterQuery) => q.period, Constraint.optional(PeriodPreset.constraint)),
      Validator.field("from", (q: LedgerFilterQuery) => q.from, Constraint.optional(dateConstraint)),
      Validator.field("to", (q: LedgerFilterQuery) => q.to, Constraint.optional(dateConstraint))
    ) { (preset, from, to) =>
      preset.map(LedgerPeriod.Preset(_)).orElse(Option.when(from.isDefined || to.isDefined)(LedgerPeriod.Dates(from, to)))
    }
      .ensure[LedgerFilterQuery]("from", Rule.Conflicts("period"))(q => q.period.isEmpty || q.from.isEmpty)
      .ensure[LedgerFilterQuery]("to", Rule.Conflicts("period"))(q => q.period.isEmpty || q.to.isEmpty)
      .ensure[LedgerFilterQuery]("to", Rule.NotBefore("from"))(q =>
        (for { f <- date(q.from); t <- date(q.to) } yield !f.isAfter(t)).getOrElse(true)
      )

  private val amount: Validator[LedgerFilterQuery, Option[AmountRange]] =
    Validator(
      Validator.field("amountMin", (q: LedgerFilterQuery) => q.amountMin, Constraint.optional(FilterAmount.constraint)),
      Validator.field("amountMax", (q: LedgerFilterQuery) => q.amountMax, Constraint.optional(FilterAmount.constraint))
    )((min, max) => Option.when(min.isDefined || max.isDefined)(AmountRange(min, max)))
      .ensure[LedgerFilterQuery]("amountMax", Rule.NotBefore("amountMin"))(q =>
        (for { min <- q.amountMin.flatMap(FilterAmount.from); max <- q.amountMax.flatMap(FilterAmount.from) } yield min.value <= max.value)
          .getOrElse(true)
      )

  private val search: Validator[LedgerFilterQuery, Option[LedgerSearch]] =
    Validator.field("q", (q: LedgerFilterQuery) => q.q, Constraint.optional(LedgerSearch.constraint))

  private val tags: Validator[LedgerFilterQuery, List[TagFilter]] = ids("tag", _.tag, tagConstraint, LedgerFilter.MaxTags)

  private val dimensions: Validator[LedgerFilterQuery, (List[EntryKind], List[AccountId], List[AccountId], List[AssetId])] =
    Validator(
      ids("kind", _.kind, EntryKind.constraint, LedgerFilter.MaxIds),
      ids("account", _.account, idOf(AccountId), LedgerFilter.MaxIds),
      ids("category", _.category, idOf(AccountId), LedgerFilter.MaxIds),
      ids("asset", _.asset, idOf(AssetId), LedgerFilter.MaxIds)
    )((_, _, _, _))

  /** Every violation of the ledger filter parameters, together; repeated values are de-duplicated. */
  val filter: Validator[LedgerFilterQuery, LedgerFilter] =
    Validator(
      Validator(search, period)((_, _)),
      dimensions,
      Validator(
        ids("subject", _.subject, idOf(SubjectId), LedgerFilter.MaxIds),
        ids("folder", _.folder, idOf(FolderId), LedgerFilter.MaxIds),
        tags
      )((_, _, _)),
      amount
    ) { case ((q, p), (kinds, accounts, categories, assets), (subjects, folders, tagFilters), range) =>
      LedgerFilter(q, p, kinds, accounts, categories, assets, subjects, folders, tagFilters, range)
    }

  private[http] def idOf[T](companion: IdCompanion[T]): Constraint[String, T] = new Constraint[String, T] {
    val rules: List[Rule] = List(Rule.Pattern("id"))

    def validate(raw: String): Validation[Rule, T] =
      companion.parse(raw.trim).fold(_ => Validation.fail(Rule.Pattern("id")), Validation.succeed(_))
  }
}
