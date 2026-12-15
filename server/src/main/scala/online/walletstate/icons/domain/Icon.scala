package online.walletstate.icons.domain

import online.walletstate.common.ids.WalletId
import online.walletstate.icons.api.*

import java.time.Instant

/** The icon without its bytes, which are read and written apart. `walletId` is empty for a global icon and never leaves the server. */
final case class Icon(
    walletId: Option[WalletId],
    id: IconId,
    contentType: IconContentType,
    purposes: List[IconPurpose],
    keywords: List[IconKeyword],
    createdAt: Instant
) {
  def scope: IconScope = if (walletId.isEmpty) IconScope.Global else IconScope.Wallet

  def view: IconView = IconView(id, scope, contentType, purposes, keywords, createdAt)
}

object IconLimits {
  val MaxWalletIcons: Int = 500
  val MaxGlobalIcons: Int = 1000
}
