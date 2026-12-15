package online.walletstate.icons.api

import online.walletstate.common.context.WalletIO
import zio.*

/** The lookup other modules use to check an icon reference. */
trait Icons {

  /** Fails with `IconNotFound` for the first id that is neither a global icon nor an icon of the current wallet. */
  def requireVisible(ids: Set[IconId]): WalletIO[IconNotFound, Unit]

  /** Fails with `IconNotFound` for the first id that is not a global icon; needs no wallet. */
  def requireGlobal(ids: Set[IconId]): IO[IconNotFound, Unit]
}

/** Management of the global icons; every write runs in a system transaction inside `icons`. */
trait GlobalIcons {

  /** The global icons in upload order. */
  def list: UIO[List[IconView]]

  def upload(data: NewIcon): IO[IconLimitReached, UploadedIcon]

  def edit(id: IconId, data: IconEdit): IO[IconNotFound, IconView]

  def content(id: IconId): IO[IconNotFound, IconFile]
}
