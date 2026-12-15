package online.walletstate.imports.http

import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import online.walletstate.imports.domain.*
import online.walletstate.imports.http.DedupBody.*
import zio.prelude.Validation

object IngestValidation {

  val DefaultLimit = 50
  val MaxLimit     = 200
  val MaxItems     = 500

  private type Check[A] = Validation[FieldViolation, A]

  private def via[A, B](path: String, constraint: Constraint[A, B], raw: A): Check[B] =
    constraint.validate(raw).mapError(FieldViolation(path, _))

  private val fieldsRule = Constraint.size[String](DedupKey.MinFields, DedupKey.MaxFields)

  private val dedup: Validator[DedupBody, DedupKey] =
    Validator(
      FieldName.constraint.rules.map(FieldViolation("field", _)) ++ fieldsRule.rules.map(FieldViolation("fields", _)) ++
        FieldName.constraint.rules.map(FieldViolation("fields[]", _)) :+ FieldViolation("fields[]", Rule.Unique),
      {
        case FieldDedupBody(f)    => via("field", FieldName.constraint, f).map(DedupKey.FieldKey(_))
        case RowHashDedupBody     => Validation.succeed(DedupKey.RowHash)
        case PayloadHashDedupBody => Validation.succeed(DedupKey.PayloadHash)
        case FieldsDedupBody(fs)  =>
          Validation.validateWith(
            via("fields", fieldsRule, fs),
            Validator.eachValue("fields", (_: Unit) => fs, FieldName.constraint).run(()),
            Validator.unique("fields", (_: Unit) => fs, (f: String) => f.trim).run(())
          )((_, names, _) => DedupKey.FieldsKey(names))
      }
    )

  private def passThrough[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  val source: Validator[SourceBody, SourceData] =
    Validator(
      Validator.field("name", (b: SourceBody) => b.name, SourceName.constraint),
      passThrough[SourceBody, (MapperId, Boolean)](b => (b.mapper, b.isActive)),
      Validator.nested("dedup", (b: SourceBody) => b.dedup, dedup),
      Validator.field("commitMode", (b: SourceBody) => b.commitMode, CommitMode.constraint)
    )((name, rest, key, mode) => SourceData(name, rest._1, key, mode, rest._2))

  val newSource: Validator[NewSourceBody, NewSource] =
    Validator(
      Validator.field("kind", (b: NewSourceBody) => b.kind, SourceKind.constraint),
      source.contramap[NewSourceBody](_.data)
    )(NewSource(_, _))

  private val limit = Constraint.optional(Constraint.range(1, MaxLimit))

  val items: Validator[ItemsQuery, ItemsFilter] =
    Validator(
      Validator.field("limit", (q: ItemsQuery) => q.limit, limit),
      Validator.field("cursor", (q: ItemsQuery) => q.cursor, Constraint.optional(Cursor.constraint[ItemKey])),
      Validator.eachValue("status", (q: ItemsQuery) => q.status, ItemStatus.constraint)
    )((l, c, statuses) => ItemsFilter(statuses.distinct, PageRequest(l.getOrElse(DefaultLimit), c)))

  val deliveries: Validator[ImportsPageQuery, DeliveriesFilter] =
    Validator(
      Validator.field("limit", (q: ImportsPageQuery) => q.limit, limit),
      Validator.field("cursor", (q: ImportsPageQuery) => q.cursor, Constraint.optional(Cursor.constraint[DeliveryKey]))
    )((l, c) => DeliveriesFilter(PageRequest(l.getOrElse(DefaultLimit), c)))

  /** The named items, 1 to 500 of them, or none for every pending item. */
  val named: Validator[ItemsBody, Option[List[ItemId]]] =
    Validator(
      Validator.field("items", (b: ItemsBody) => b.items, Constraint.optional(Constraint.size[ItemId](1, MaxItems)))
    )(identity)
}
