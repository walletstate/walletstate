package online.walletstate.icons.service

import online.walletstate.icons.api.*
import zio.*

final case class GlobalIconsLive(icons: IconsService) extends GlobalIcons {
  def list: UIO[List[IconView]]                                    = icons.listGlobal
  def upload(data: NewIcon): IO[IconLimitReached, UploadedIcon]    = icons.uploadGlobal(data)
  def edit(id: IconId, data: IconEdit): IO[IconNotFound, IconView] = icons.editGlobal(id, data)
  def content(id: IconId): IO[IconNotFound, IconFile]              = icons.contentGlobal(id)
}
