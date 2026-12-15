package online.walletstate.icons.api

import online.walletstate.common.errors.*

sealed trait IconError extends AppError

/** Unknown, or not visible to the wallet: another wallet's icon is indistinguishable from a missing one. */
final case class IconNotFound(id: IconId) extends IconError, NotFound {
  def message: String = s"Icon ${id.value} not found"
}

final case class IconLimitReached(limit: Int) extends IconError, Conflict {
  def message: String = s"At most $limit icons are allowed here"
}
