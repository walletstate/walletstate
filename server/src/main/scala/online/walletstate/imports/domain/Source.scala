package online.walletstate.imports.domain

import online.walletstate.common.ids.{UserId, WalletId}
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** `walletId` is internal and never leaves the server; `secret` is set exactly for a `Webhook`. */
final case class Source(
    id: SourceId,
    walletId: WalletId,
    kind: SourceKind,
    name: SourceName,
    mapperId: MapperId,
    dedup: DedupKey,
    commitMode: CommitMode,
    isActive: Boolean,
    secret: Option[WebhookSecret],
    updatedBy: UserId,
    updatedAt: Instant
)

object Source {
  val MaxSources: Int = 20
}

/** A source body that passed validation. */
final case class SourceData(name: SourceName, mapper: MapperId, dedup: DedupKey, commitMode: CommitMode, isActive: Boolean)

/** A create body that passed validation. */
final case class NewSource(kind: SourceKind, data: SourceData)

/** A source with what is derived from its items and deliveries. */
final case class SourceInfo(source: Source, counts: List[StatusCount], lastDeliveryAt: Option[Instant]) {
  def pending: Int = counts.collect { case StatusCount(ItemStatus.Pending, n) => n }.sum
}

final case class WebhookView(secret: WebhookSecret)

object WebhookView {
  given Schema[WebhookView] = DeriveSchema.gen[WebhookView]
}

final case class SourceView(
    id: SourceId,
    kind: SourceKind,
    name: SourceName,
    mapper: MapperId,
    dedup: DedupKey,
    commitMode: CommitMode,
    isActive: Boolean,
    updatedBy: UserId,
    updatedAt: Instant,
    pending: Int,
    counts: List[StatusCount],
    lastDeliveryAt: Option[Instant],
    webhook: Option[WebhookView]
)

object SourceView {
  def of(i: SourceInfo): SourceView = {
    val s = i.source
    SourceView(
      s.id,
      s.kind,
      s.name,
      s.mapperId,
      s.dedup,
      s.commitMode,
      s.isActive,
      s.updatedBy,
      s.updatedAt,
      i.pending,
      i.counts,
      i.lastDeliveryAt,
      s.secret.map(WebhookView(_))
    )
  }

  given Schema[SourceView] = DeriveSchema.gen[SourceView]
}
