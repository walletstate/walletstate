package online.walletstate.wallets.unsorted.http

import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.wallets.api.{EntryId, EntryRevision, TransferCandidate}
import online.walletstate.wallets.entries.domain.EntryKey
import online.walletstate.wallets.unsorted.domain.MergeKey
import zio.prelude.Validation

object UnsortedValidation {

  val DefaultLimit: Int = 50
  val MaxLimit: Int     = 100

  private val limit   = Constraint.optional(Constraint.range(1, MaxLimit))
  private val version = Constraint.range(1, Int.MaxValue)

  private val entryId: Constraint[String, EntryId] = new Constraint[String, EntryId] {
    val rules: List[Rule] = List(Rule.Pattern("id"))

    def validate(raw: String): Validation[Rule, EntryId] =
      EntryId.parse(raw.trim).fold(_ => Validation.fail(Rule.Pattern("id")), Validation.succeed(_))
  }

  private val revision: Validator[EntryRevision, EntryRevision] =
    Validator(
      Validator[EntryRevision, EntryId](Nil, r => Validation.succeed(r.entry)),
      Validator.field("version", (r: EntryRevision) => r.version, version)
    )(EntryRevision.apply)

  val queue: Validator[UnsortedPageQuery, QueueRequest] =
    Validator(
      Validator.field("limit", (q: UnsortedPageQuery) => q.limit, limit),
      Validator.field("cursor", (q: UnsortedPageQuery) => q.cursor, Constraint.optional(Cursor.constraint[EntryKey]))
    )((l, c) => QueueRequest(PageRequest(l.getOrElse(DefaultLimit), c)))

  val merges: Validator[MergesQuery, MergesRequest] =
    Validator(
      Validator.field("limit", (q: MergesQuery) => q.limit, limit),
      Validator.field("cursor", (q: MergesQuery) => q.cursor, Constraint.optional(Cursor.constraint[MergeKey])),
      Validator.field("of", (q: MergesQuery) => q.of, Constraint.optional(entryId))
    )((l, c, of) => MergesRequest(of, PageRequest(l.getOrElse(DefaultLimit), c)))

  val merge: Validator[MergeBody, TransferCandidate] =
    Validator(
      Validator.nested("outgoing", (b: MergeBody) => b.outgoing, revision),
      Validator.nested("incoming", (b: MergeBody) => b.incoming, revision)
    )(TransferCandidate.apply)

  val undo: Validator[UndoBody, Int] =
    Validator.field("version", (b: UndoBody) => b.version, version)
}
