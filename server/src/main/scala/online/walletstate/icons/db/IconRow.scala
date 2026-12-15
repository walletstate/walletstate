package online.walletstate.icons.db

import online.walletstate.common.ids.WalletId
import online.walletstate.icons.api.*

import java.time.Instant

/** The `icons` row with its bytes. */
final case class IconRow(
    walletId: Option[WalletId],
    id: IconId,
    contentType: IconContentType,
    content: Array[Byte],
    purposes: List[IconPurpose],
    keywords: List[IconKeyword],
    createdAt: Instant
)

object IconRow {
  def of(wallet: Option[WalletId], data: NewIcon, createdAt: Instant): IconRow =
    IconRow(wallet, data.content.id, data.content.contentType, data.content.bytes.toArray, data.purposes, data.keywords, createdAt)
}
