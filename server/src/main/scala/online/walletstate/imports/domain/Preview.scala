package online.walletstate.imports.domain

import online.walletstate.common.values.{Tag, Tags}
import online.walletstate.wallets.api.{DraftProblem, EntryDescription, EntryDraft, EntryKind, PostingDraft}
import zio.schema.annotation.discriminatorName
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** A field of a row as text; `value` is empty when the row has none. */
final case class PreviewField(name: FieldName, value: Option[String])

object PreviewField {
  given Schema[PreviewField] = DeriveSchema.gen[PreviewField]
}

/** The entry a row would produce. */
final case class DraftView(datetime: Instant, description: Option[EntryDescription], kind: EntryKind, tags: List[Tag], postings: List[PostingDraft])

object DraftView {
  import Tags.toList

  def of(d: EntryDraft): DraftView = DraftView(d.datetime, d.description, d.kind, d.tags.toList, d.postings)

  given Schema[DraftView] = DeriveSchema.gen[DraftView]
}

@discriminatorName("kind")
enum PreviewOutcome {

  /** `problems` are what the ledger would refuse in the draft. */
  case Drafted(draft: DraftView, problems: List[DraftProblem])
  case Skipped(reason: SkipReason)
}

object PreviewOutcome {
  given Schema[PreviewOutcome] = DeriveSchema.gen[PreviewOutcome]
}

final case class PreviewRow(index: Int, fields: List[PreviewField], problems: List[ExtractProblem], outcome: PreviewOutcome)

object PreviewRow {
  def of(row: Row, mapper: ExtractConfig, outcome: PreviewOutcome): PreviewRow =
    PreviewRow(row.index, mapper.fields.map(f => PreviewField(f.name, row.values.get(f.name).map(_.show))), row.problems, outcome)

  given Schema[PreviewRow] = DeriveSchema.gen[PreviewRow]
}

/** `total` rows were extracted; `rows` are the first ones. */
final case class MapperPreview(total: Int, rows: List[PreviewRow])

object MapperPreview {
  val MaxRows: Int        = 200
  val MaxSampleBytes: Int = 1024 * 1024

  given Schema[MapperPreview] = DeriveSchema.gen[MapperPreview]
}
