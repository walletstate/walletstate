package online.walletstate.wallets.tags.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.tags.db.TagsQueries
import online.walletstate.wallets.tags.domain.*
import zio.*

trait TagsService {

  /** The tags of the wallet's entities of `kind` (all kinds when absent) with their values, keys and values in code point order. */
  def list(kind: Option[TagKind]): WalletIO[Nothing, List[TagSummary]]
}

final case class TagsServiceLive(quill: WalletStateQuill) extends TagsService, TagsQueries {

  def list(kind: Option[TagKind]): WalletIO[Nothing, List[TagSummary]] =
    quill.inWallet(tagCounts(kind.fold(TagKind.values.toSet)(Set(_))).orDie).map { rows =>
      val byKey = rows.groupBy(_.key)
      rows.map(_.key).distinct.map(key => TagSummary(key, byKey(key).map(r => TagValueCount(r.value, r.count))))
    }
}

object TagsServiceLive {
  val layer = ZLayer.fromFunction(TagsServiceLive.apply)
}
