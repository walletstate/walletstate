package online.walletstate.icons.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import online.walletstate.common.time.WalletStateClock
import online.walletstate.icons.api.*
import online.walletstate.icons.db.{IconRow, IconsQueries}
import online.walletstate.icons.domain.{Icon, IconLimits}
import zio.*

import java.sql.SQLException
import java.time.Instant

trait IconsService extends Icons {
  def upload(data: NewIcon): WalletIO[IconLimitReached, UploadedIcon]
  def edit(id: IconId, data: IconEdit): WalletIO[IconNotFound, IconView]
  def list: WalletIO[Nothing, List[IconView]]
  def content(id: IconId): WalletIO[IconNotFound, IconFile]

  def listGlobal: UIO[List[IconView]]
  def uploadGlobal(data: NewIcon): IO[IconLimitReached, UploadedIcon]
  def editGlobal(id: IconId, data: IconEdit): IO[IconNotFound, IconView]
  def contentGlobal(id: IconId): IO[IconNotFound, IconFile]
}

final case class IconsServiceLive(quill: WalletStateQuill) extends IconsService, IconsQueries {

  def upload(data: NewIcon): WalletIO[IconLimitReached, UploadedIcon] =
    for {
      ctx      <- ZIO.service[WalletContext]
      uploaded <- quill.inWallet[Any, IconLimitReached, UploadedIcon](
        for {
          _        <- lockIcons(Some(ctx.wallet)).orDie
          now      <- WalletStateClock.now
          existing <- visibleIcon(data.content.id).orDie
          uploaded <- existing match {
            case Some(icon) => ZIO.succeed(UploadedIcon(icon.view, created = false))
            case None       => insertNew(Some(ctx.wallet), data, now, IconLimits.MaxWalletIcons, ownIconCount(ctx.wallet))
          }
        } yield uploaded
      )
    } yield uploaded

  def edit(id: IconId, data: IconEdit): WalletIO[IconNotFound, IconView] =
    ZIO.serviceWithZIO[WalletContext](ctx =>
      quill.inWallet(
        for {
          updated <- updateOwnIcon(ctx.wallet, id, data).orDie
          _       <- ZIO.fail(IconNotFound(id)).when(updated == 0)
          icon    <- ownIcon(ctx.wallet, id).orDie.someOrFail(IconNotFound(id))
        } yield icon.view
      )
    )

  def list: WalletIO[Nothing, List[IconView]] =
    quill.inWallet(visibleIcons).orDie.map { icons =>
      val global = icons.filter(_.walletId.isEmpty)
      val ids    = global.map(_.id).toSet
      (global ++ icons.filter(i => i.walletId.isDefined && !ids.contains(i.id))).map(_.view)
    }

  def content(id: IconId): WalletIO[IconNotFound, IconFile] =
    quill.inWallet(iconFile(id)).orDie.someOrFail(IconNotFound(id))

  def requireVisible(ids: Set[IconId]): WalletIO[IconNotFound, Unit] =
    ZIO.unless(ids.isEmpty)(
      quill.inWallet(visibleIconIds(ids.toList)).orDie.flatMap(found =>
        ZIO.foreachDiscard(ids.toList.sortBy(_.value))(id => ZIO.fail(IconNotFound(id)).unless(found.contains(id)))
      )
    ).unit

  def requireGlobal(ids: Set[IconId]): IO[IconNotFound, Unit] =
    ZIO.unless(ids.isEmpty)(
      quill.global(globalIconIds(ids.toList)).orDie.flatMap(found =>
        ZIO.foreachDiscard(ids.toList.sortBy(_.value))(id => ZIO.fail(IconNotFound(id)).unless(found.contains(id)))
      )
    ).unit

  def listGlobal: UIO[List[IconView]] = quill.global(globalIcons).orDie.map(_.map(_.view))

  def uploadGlobal(data: NewIcon): IO[IconLimitReached, UploadedIcon] =
    quill.global(
      for {
        _        <- lockIcons(None).orDie
        now      <- WalletStateClock.now
        existing <- globalIcon(data.content.id).orDie
        uploaded <- existing match {
          case Some(icon) => ZIO.succeed(UploadedIcon(icon.view, created = false))
          case None       => insertNew(None, data, now, IconLimits.MaxGlobalIcons, globalIconCount)
        }
      } yield uploaded
    )

  def editGlobal(id: IconId, data: IconEdit): IO[IconNotFound, IconView] =
    quill.global(
      for {
        updated <- updateGlobalIcon(id, data).orDie
        _       <- ZIO.fail(IconNotFound(id)).when(updated == 0)
        icon    <- globalIcon(id).orDie.someOrFail(IconNotFound(id))
      } yield icon.view
    )

  def contentGlobal(id: IconId): IO[IconNotFound, IconFile] =
    quill.global(iconFile(id)).orDie.someOrFail(IconNotFound(id))

  // Runs under the lock of the library the icon goes into; a concurrent insert of the same id is read back instead.
  private def insertNew(
      wallet: Option[WalletId],
      data: NewIcon,
      now: Instant,
      limit: Int,
      count: IO[SQLException, Long]
  ): IO[IconLimitReached, UploadedIcon] =
    for {
      held     <- count.orDie
      _        <- ZIO.fail(IconLimitReached(limit)).when(held >= limit)
      inserted <- insertIcon(IconRow.of(wallet, data, now)).orDie
      icon     <- (if (inserted > 0) ZIO.succeed(Icon(wallet, data.content.id, data.content.contentType, data.purposes, data.keywords, now))
               else visibleIcon(data.content.id).orDie.someOrElseZIO(ZIO.die(new IllegalStateException("Icon vanished after a conflicting insert"))))
    } yield UploadedIcon(icon.view, created = inserted > 0)
}

object IconsServiceLive {
  val layer = ZLayer.fromFunction(IconsServiceLive.apply)
}
