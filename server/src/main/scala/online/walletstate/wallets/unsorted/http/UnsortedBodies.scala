package online.walletstate.wallets.unsorted.http

import online.walletstate.common.paging.PageRequest
import online.walletstate.wallets.api.{EntryId, EntryRevision}
import online.walletstate.wallets.entries.domain.EntryKey
import online.walletstate.wallets.unsorted.domain.MergeKey
import zio.schema.{DeriveSchema, Schema}

final case class MergeBody(outgoing: EntryRevision, incoming: EntryRevision)

object MergeBody {
  given Schema[MergeBody] = DeriveSchema.gen[MergeBody]
}

final case class DismissBody(outgoing: EntryId, incoming: EntryId)

object DismissBody {
  given Schema[DismissBody] = DeriveSchema.gen[DismissBody]
}

final case class UndoBody(version: Int)

object UndoBody {
  given Schema[UndoBody] = DeriveSchema.gen[UndoBody]
}

final case class UnsortedPageQuery(limit: Option[Int], cursor: Option[String])

object UnsortedPageQuery {
  given Schema[UnsortedPageQuery] = DeriveSchema.gen[UnsortedPageQuery]
}

final case class MergesQuery(limit: Option[Int], cursor: Option[String], of: Option[String])

object MergesQuery {
  given Schema[MergesQuery] = DeriveSchema.gen[MergesQuery]
}

final case class QueueRequest(page: PageRequest[EntryKey])

final case class MergesRequest(of: Option[EntryId], page: PageRequest[MergeKey])
