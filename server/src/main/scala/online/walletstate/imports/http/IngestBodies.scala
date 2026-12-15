package online.walletstate.imports.http

import online.walletstate.imports.domain.{ItemId, MapperId}
import zio.schema.annotation.{caseName, discriminatorName}
import zio.schema.{DeriveSchema, Schema}

/** How a source builds the dedup key, as the client sends it. */
@discriminatorName("kind")
sealed trait DedupBody

object DedupBody {
  @caseName("Field") final case class FieldDedupBody(field: String)          extends DedupBody
  @caseName("Fields") final case class FieldsDedupBody(fields: List[String]) extends DedupBody
  @caseName("RowHash") case object RowHashDedupBody                          extends DedupBody
  @caseName("PayloadHash") case object PayloadHashDedupBody                  extends DedupBody

  given Schema[DedupBody] = DeriveSchema.gen[DedupBody]
}

/** The body of `PUT /api/imports/sources/{sourceId}`. */
final case class SourceBody(name: String, mapper: MapperId, dedup: DedupBody, commitMode: String, isActive: Boolean)

object SourceBody {
  given Schema[SourceBody] = DeriveSchema.gen[SourceBody]
}

/** The body of `POST /api/imports/sources`: the source and its kind, which is fixed from then on. */
final case class NewSourceBody(kind: String, name: String, mapper: MapperId, dedup: DedupBody, commitMode: String, isActive: Boolean) {
  def data: SourceBody = SourceBody(name, mapper, dedup, commitMode, isActive)
}

object NewSourceBody {
  given Schema[NewSourceBody] = DeriveSchema.gen[NewSourceBody]
}

/** The body of the commit and discard of items: the named items, or every pending one. */
final case class ItemsBody(items: Option[List[ItemId]])

object ItemsBody {
  given Schema[ItemsBody] = DeriveSchema.gen[ItemsBody]
}

/** The paging parameters of a list. */
final case class ImportsPageQuery(limit: Option[Int], cursor: Option[String])

object ImportsPageQuery {
  given Schema[ImportsPageQuery] = DeriveSchema.gen[ImportsPageQuery]
}

/** The query of `GET /api/imports/sources/{sourceId}/items`; `status` may repeat. */
final case class ItemsQuery(limit: Option[Int], cursor: Option[String], status: List[String])

object ItemsQuery {
  given Schema[ItemsQuery] = DeriveSchema.gen[ItemsQuery]
}

/** A valid items list request. */
final case class ItemsFilter(
    statuses: List[online.walletstate.imports.domain.ItemStatus],
    page: online.walletstate.common.paging.PageRequest[online.walletstate.imports.domain.ItemKey]
)

/** A valid deliveries list request. */
final case class DeliveriesFilter(page: online.walletstate.common.paging.PageRequest[online.walletstate.imports.domain.DeliveryKey])
