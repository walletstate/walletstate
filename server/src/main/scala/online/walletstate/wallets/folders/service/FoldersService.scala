package online.walletstate.wallets.folders.service

import online.walletstate.wallets.api.FolderId
import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.wallets.folders.db.FoldersQueries
import online.walletstate.wallets.folders.domain.*
import zio.*

import java.sql.SQLException

trait FoldersService {
  def list(kind: FolderKind): WalletIO[Nothing, List[Folder]]
  def create(data: NewFolder): WalletIO[ParentFolderNotFound | FolderNameTaken | FolderTooDeep | FolderLimitReached, Folder]
  def rename(id: FolderId, name: FolderName): WalletIO[FolderNotFound | FolderNameTaken, Folder]
  def move(id: FolderId, to: FolderMove): WalletIO[FolderNotFound | ParentFolderNotFound | FolderCycle | FolderNameTaken | FolderTooDeep, Folder]
  def delete(id: FolderId): WalletIO[FolderNotFound | FolderNotEmpty, Unit]

  /**
   * Takes the wallet's lock on a tree of the kind until the caller's transaction ends. Opens no transaction: it must run inside the caller's wallet
   * transaction.
   */
  def lockTreeInTransaction(kind: FolderKind): UIO[Unit]

  /** The kind of a folder RLS shows. Opens no transaction: it must run inside the caller's wallet transaction. */
  def kindInTransaction(id: FolderId): UIO[Option[FolderKind]]

  /** The folders among `ids` that exist in the current wallet and all their descendants. Opens no transaction: it must run inside the caller's. */
  def withDescendantsInTransaction(ids: List[FolderId]): UIO[List[Folder]]
}

final case class FoldersServiceLive(quill: WalletStateQuill, ids: IdGenerator) extends FoldersService, FoldersQueries {

  def list(kind: FolderKind): WalletIO[Nothing, List[Folder]] =
    quill.inWallet(loadTree(kind)).orDie.map(_.ordered)

  def create(data: NewFolder): WalletIO[ParentFolderNotFound | FolderNameTaken | FolderTooDeep | FolderLimitReached, Folder] =
    for {
      ctx    <- ZIO.service[WalletContext]
      id     <- ids.next[FolderId]
      folder <- quill.inWallet[Any, ParentFolderNotFound | FolderNameTaken | FolderTooDeep | FolderLimitReached, Folder](
        for {
          _    <- lockTree(data.kind).orDie
          tree <- loadTree(data.kind).orDie
          idx  <- ZIO.fromEither[ParentFolderNotFound | FolderLimitReached | FolderTooDeep, Int](tree.placeNew(data.parent))
          folder = Folder(id, ctx.wallet, data.kind, data.parent, data.name, idx)
          _ <- nameTaken(data.name)(insertFolder(folder))
        } yield folder
      )
    } yield folder

  def rename(id: FolderId, name: FolderName): WalletIO[FolderNotFound | FolderNameTaken, Folder] =
    quill.inWallet(nameTaken(name)(renameFolderRow(id, name)).someOrFail(FolderNotFound(id)))

  def move(
      id: FolderId,
      to: FolderMove
  ): WalletIO[FolderNotFound | ParentFolderNotFound | FolderCycle | FolderNameTaken | FolderTooDeep, Folder] =
    quill.inWallet(
      for {
        kind   <- kindOf(id)
        _      <- lockTree(kind).orDie
        before <- loadTree(kind).orDie
        after  <- ZIO.fromEither(before.moved(id, to.parent, to.index))
        moved  <- ZIO.fromOption(after.get(id)).orElseFail(FolderNotFound(id))
        // Only the moved folder can meet a sibling with its name; the renumbered rows keep theirs.
        _ <- nameTaken(moved.name)(placeFolderRow(moved))
        _ <- ZIO.foreachDiscard(after.changesFrom(before).filter(_.id != id))(f => placeFolderRow(f).orDie)
      } yield moved
    )

  def delete(id: FolderId): WalletIO[FolderNotFound | FolderNotEmpty, Unit] =
    quill.inWallet(
      for {
        kind   <- kindOf(id)
        _      <- lockTree(kind).orDie
        before <- loadTree(kind).orDie
        after  <- ZIO.fromEither(before.removed(id))
        // The foreign keys of accounts and wallet_assets know whether the folder still holds any, retired and disabled ones included.
        _ <- deleteFolderRow(id).catchAll(e => if (e.getSQLState == "23503") ZIO.fail(FolderNotEmpty(id)) else ZIO.die(e))
        _ <- ZIO.foreachDiscard(after.changesFrom(before))(f => placeFolderRow(f).orDie)
      } yield ()
    )

  def lockTreeInTransaction(kind: FolderKind): UIO[Unit] = lockTree(kind).orDie

  def kindInTransaction(id: FolderId): UIO[Option[FolderKind]] = folderKind(id).orDie

  def withDescendantsInTransaction(ids: List[FolderId]): UIO[List[Folder]] = foldersWithDescendants(ids).orDie

  private def loadTree(kind: FolderKind): IO[SQLException, FolderTree] = foldersOfKind(kind).map(FolderTree.of)

  // The kind is needed to take the lock before the tree is read; a folder RLS hides is not found.
  private def kindOf(id: FolderId): IO[FolderNotFound, FolderKind] =
    folderKind(id).orDie.someOrFail(FolderNotFound(id))

  private def nameTaken[A](name: FolderName)(io: IO[SQLException, A]): IO[FolderNameTaken, A] =
    io.catchAll(e => if (e.getSQLState == "23505") ZIO.fail(FolderNameTaken(name)) else ZIO.die(e))
}

object FoldersServiceLive {
  val layer = ZLayer.fromFunction(FoldersServiceLive.apply)
}
