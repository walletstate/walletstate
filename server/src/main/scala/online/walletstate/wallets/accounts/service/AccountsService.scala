package online.walletstate.wallets.accounts.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{IdGenerator, WalletId}
import online.walletstate.common.values.Tags
import online.walletstate.icons.api.{IconNotFound, Icons}
import online.walletstate.wallets.accounts.db.{AccountRow, AccountsQueries}
import online.walletstate.wallets.accounts.domain.*
import online.walletstate.wallets.accounts.domain.AccountOrder.folderKind
import online.walletstate.wallets.api.{AccountId, AccountName, AccountRole, AccountType, AssetId, FolderId}
import online.walletstate.wallets.assets.service.WalletAssetsService
import online.walletstate.wallets.folders.domain.{FolderKind, Positions}
import online.walletstate.wallets.folders.service.FoldersService
import zio.*

import java.sql.SQLException

trait AccountsService {
  def list: WalletIO[Nothing, List[Account]]
  def create(
      data: NewAccount
  ): WalletIO[AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | AccountLimitReached | IconNotFound, Account]
  def update(
      id: AccountId,
      edit: AccountEdit
  ): WalletIO[AccountNotFound | AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | SystemAccountReadOnly | IconNotFound, Account]
  def move(id: AccountId, to: AccountMove): WalletIO[AccountNotFound | AccountFolderNotFound | SystemAccountReadOnly, Account]
  def retire(id: AccountId): WalletIO[AccountNotFound | SystemAccountReadOnly, Account]
  def reactivate(id: AccountId): WalletIO[AccountNotFound, Account]

  /** Inserts the wallet's system accounts. Runs in the caller's transaction, which must already have `app.wallet_id` set to `wallet`. */
  def createSystemAccounts(wallet: WalletId): UIO[Unit]

  /** The accounts of the current wallet among `ids`. Opens no transaction: it must run inside the caller's wallet transaction. */
  def accountsInTransaction(ids: List[AccountId]): UIO[List[Account]]

  /** The current wallet's `Conversion` account. Opens no transaction: it must run inside the caller's wallet transaction. */
  def conversionAccountInTransaction: UIO[AccountId]

  /** The current wallet's system account of the role. Opens no transaction: it must run inside the caller's wallet transaction. */
  def systemAccountInTransaction(role: AccountRole): UIO[AccountId]

  /** The accounts of the current wallet, retired included, in any of the folders. Opens no transaction: it must run inside the caller's. */
  def inFoldersInTransaction(folders: Set[FolderId]): UIO[Set[AccountId]]
}

final case class AccountsServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    folders: FoldersService,
    walletAssets: WalletAssetsService,
    icons: Icons
) extends AccountsService,
      AccountsQueries {

  def list: WalletIO[Nothing, List[Account]] = quill.inWallet(allAccounts).orDie.map(AccountOrder.listing)

  def create(
      data: NewAccount
  ): WalletIO[AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | AccountLimitReached | IconNotFound, Account] =
    for {
      _       <- icons.requireVisible(data.icon.toSet)
      ctx     <- ZIO.service[WalletContext]
      id      <- ids.next[AccountId]
      account <- quill.inWallet[Any, AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | AccountLimitReached, Account] {
        val tree = data.`type`.folderKind
        for {
          _    <- folders.lockTreeInTransaction(tree)
          rows <- treeRows(tree).orDie
          _    <- checkFolder(tree, data.folder)
          _    <- ZIO.fail(AccountLimitReached(AccountOrder.MaxAccounts)).when(rows.size >= AccountOrder.MaxAccounts)
          _    <- checkAssets(data.supportedAssets)
          row = AccountRow(
            ctx.wallet,
            id,
            data.`type`,
            None,
            data.folder,
            data.name,
            data.icon,
            data.tags,
            rows.count(_.folderId == data.folder),
            isActive = true
          )
          _ <- nameTaken(data.name)(insertAccountRow(row))
          _ <- replaceAccountAssets(ctx.wallet, id, data.supportedAssets).orDie
        } yield row.toAccount(data.supportedAssets)
      }
    } yield account

  def update(
      id: AccountId,
      edit: AccountEdit
  ): WalletIO[AccountNotFound | AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | SystemAccountReadOnly | IconNotFound, Account] =
    icons.requireVisible(edit.icon.toSet) *>
      quill.inWallet[
        WalletContext,
        AccountNotFound | AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | SystemAccountReadOnly,
        Account
      ](
        for {
          row <- lockedRow(id)
          tree  = row.`type`.folderKind
          moved = edit.folder != row.folderId
          _       <- checkFolder(tree, edit.folder).when(moved)
          current <- accountAssetsOf(id).orDie
          _       <- checkAssets(edit.supportedAssets.filterNot(current.contains))
          rows    <- treeRows(tree).orDie
          placed = row.copy(
            folderId = edit.folder,
            name = edit.name,
            iconId = edit.icon,
            tags = edit.tags,
            idx = if (moved) rows.count(_.folderId == edit.folder) else row.idx
          )
          _ <- nameTaken(edit.name)(updateAccountRow(placed))
          _ <- replaceAccountAssets(row.walletId, id, edit.supportedAssets).orDie
          before = rows.map(r => r.id -> r.idx).toMap
          _ <- ZIO.foreachDiscard(departing(rows, row).filter(r => !before.get(r.id).contains(r.idx)))(placeAccountRow(_).orDie).when(moved)
        } yield placed.toAccount(edit.supportedAssets)
      )

  def move(id: AccountId, to: AccountMove): WalletIO[AccountNotFound | AccountFolderNotFound | SystemAccountReadOnly, Account] =
    quill.inWallet(
      for {
        row  <- lockedRow(id)
        tree <- ZIO.succeed(row.`type`.folderKind)
        _    <- checkFolder(tree, to.folder)
        rows <- treeRows(tree).orDie
        target = rows.filter(_.folderId == to.folder).sortBy(byPosition)
        placed = Positions.placeAt(target, row.copy(folderId = to.folder), to.index)
        left   = if (row.folderId == to.folder) Nil else departing(rows, row)
        before = rows.map(r => r.id -> r).toMap
        _ <- ZIO.foreachDiscard((left ++ placed).filter(r => before.get(r.id).exists(b => b.folderId != r.folderId || b.idx != r.idx)))(
          placeAccountRow(_).orDie
        )
        moved  <- ZIO.fromOption(placed.find(_.id == id)).orElseFail(AccountNotFound(id))
        assets <- accountAssetsOf(id).orDie
      } yield moved.toAccount(assets)
    )

  def retire(id: AccountId): WalletIO[AccountNotFound | SystemAccountReadOnly, Account] =
    quill.inWallet(
      for {
        row    <- rowOf(id)
        _      <- ZIO.fail(SystemAccountReadOnly(id)).when(row.role.isDefined)
        _      <- setAccountActive(id, false).orDie.when(row.isActive)
        assets <- accountAssetsOf(id).orDie
      } yield row.copy(isActive = false).toAccount(assets)
    )

  def reactivate(id: AccountId): WalletIO[AccountNotFound, Account] =
    quill.inWallet(
      for {
        row    <- rowOf(id)
        _      <- setAccountActive(id, true).orDie.unless(row.isActive)
        assets <- accountAssetsOf(id).orDie
      } yield row.copy(isActive = true).toAccount(assets)
    )

  def createSystemAccounts(wallet: WalletId): UIO[Unit] =
    ZIO.foreachDiscard(AccountRole.values.toList.zipWithIndex) { (role, idx) =>
      for {
        id <- ids.next[AccountId]
        name = AccountName.from(role.toString).getOrElse(throw new IllegalStateException(s"Invalid system account name $role"))
        _ <- insertAccountRow(AccountRow(wallet, id, AccountType.Equity, Some(role), None, name, None, Tags.empty, idx, isActive = true)).orDie
      } yield ()
    }

  def accountsInTransaction(ids: List[AccountId]): UIO[List[Account]] = accountsByIds(ids).orDie

  def inFoldersInTransaction(folders: Set[FolderId]): UIO[Set[AccountId]] = accountIdsInFolders(folders).orDie.map(_.toSet)

  def conversionAccountInTransaction: UIO[AccountId] = systemAccountInTransaction(AccountRole.Conversion)

  def systemAccountInTransaction(role: AccountRole): UIO[AccountId] =
    systemAccountId(role).orDie.someOrElseZIO(ZIO.die(new IllegalStateException(s"The wallet has no $role account")))

  private def byPosition(r: AccountRow): (Int, Long) = (r.idx, r.id.toLong)

  // The accounts left in the folder `row` departs from, renumbered.
  private def departing(rows: List[AccountRow], row: AccountRow): List[AccountRow] =
    Positions.renumber(rows.filter(r => r.folderId == row.folderId && r.id != row.id).sortBy(byPosition))

  private def rowOf(id: AccountId): IO[AccountNotFound, AccountRow] = accountRowById(id).orDie.someOrFail(AccountNotFound(id))

  // The tree is known only from the row, so the row is read again once the tree lock is held.
  private def lockedRow(id: AccountId): IO[AccountNotFound | SystemAccountReadOnly, AccountRow] =
    for {
      first <- rowOf(id)
      _     <- ZIO.fail(SystemAccountReadOnly(id)).when(first.role.isDefined)
      _     <- folders.lockTreeInTransaction(first.`type`.folderKind)
      row   <- rowOf(id)
    } yield row

  private def checkFolder(tree: FolderKind, folder: Option[FolderId]): IO[AccountFolderNotFound, Unit] =
    ZIO.foreachDiscard(folder)(f =>
      folders.kindInTransaction(f).flatMap(kind => ZIO.fail(AccountFolderNotFound(f)).unless(kind.contains(tree)))
    )

  // Assets the request adds must be enabled in the wallet and active; the first offender is reported.
  private def checkAssets(wanted: List[AssetId]): IO[SupportedAssetNotFound, Unit] =
    walletAssets.enabledInTransaction(wanted).flatMap(found =>
      ZIO.foreachDiscard(wanted)(a => ZIO.fail(SupportedAssetNotFound(a)).unless(found.contains(a)))
    )

  private def nameTaken[A](name: AccountName)(io: IO[SQLException, A]): IO[AccountNameTaken, A] =
    io.catchAll(e => if (e.getSQLState == "23505") ZIO.fail(AccountNameTaken(name)) else ZIO.die(e))
}

object AccountsServiceLive {
  val layer = ZLayer.fromFunction(AccountsServiceLive.apply)
}
