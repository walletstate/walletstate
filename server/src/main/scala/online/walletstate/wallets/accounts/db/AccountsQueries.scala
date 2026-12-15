package online.walletstate.wallets.accounts.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import online.walletstate.wallets.accounts.domain.*
import online.walletstate.wallets.accounts.domain.AccountOrder.folderKind
import online.walletstate.wallets.api.{AccountId, AccountRole, AccountType, AssetId}
import online.walletstate.wallets.folders.domain.{FolderId, FolderKind}
import zio.*

import java.sql.SQLException

trait AccountsQueries {
  val quill: WalletStateQuill
  import quill.*

  // The row type is not named after its table, so the one table name is given here.
  protected inline def accountRows = quote(querySchema[AccountRow]("accounts"))

  protected def insertAccountRow(r: AccountRow): IO[SQLException, Unit] = run(accountRows.insertValue(lift(r))).unit

  protected def accountRowById(id: AccountId): IO[SQLException, Option[AccountRow]] =
    run(accountRows.filter(_.id == lift(id))).map(_.headOption)

  /** The non-system accounts of a tree, retired included, in no particular order. */
  protected def treeRows(tree: FolderKind): IO[SQLException, List[AccountRow]] = {
    val types = AccountType.values.filter(_.folderKind == tree).toList
    run(accountRows.filter(a => a.role.isEmpty && liftQuery(types).contains(a.`type`)))
  }

  /** The accounts, retired included, in any of the folders. */
  protected def accountIdsInFolders(folders: Set[FolderId]): IO[SQLException, List[AccountId]] =
    run(accountRows.filter(a => a.folderId.anyOf(lift(folders.toList.map(_.toLong)))).map(_.id))

  protected def updateAccountRow(r: AccountRow): IO[SQLException, Unit] =
    run(
      accountRows
        .filter(_.id == lift(r.id))
        .update(_.folderId -> lift(r.folderId), _.name -> lift(r.name), _.iconId -> lift(r.iconId), _.tags -> lift(r.tags), _.idx -> lift(r.idx))
    ).unit

  protected def placeAccountRow(r: AccountRow): IO[SQLException, Unit] =
    run(accountRows.filter(_.id == lift(r.id)).update(_.folderId -> lift(r.folderId), _.idx -> lift(r.idx))).unit

  protected def setAccountActive(id: AccountId, active: Boolean): IO[SQLException, Unit] =
    run(accountRows.filter(_.id == lift(id)).update(_.isActive -> lift(active))).unit

  protected def accountAssetsOf(id: AccountId): IO[SQLException, List[AssetId]] =
    run(query[AccountAsset].filter(_.accountId == lift(id)).sortBy(_.idx).map(_.assetId))

  protected def replaceAccountAssets(wallet: WalletId, id: AccountId, assets: List[AssetId]): IO[SQLException, Unit] = {
    val rows = assets.zipWithIndex.map((a, i) => AccountAsset(wallet, id, a, i))
    run(query[AccountAsset].filter(_.accountId == lift(id)).delete) *>
      ZIO.when(rows.nonEmpty)(run(liftQuery(rows).foreach(r => query[AccountAsset].insertValue(r)))).unit
  }

  /** The accounts among `ids` that RLS shows, with their supported assets in order. */
  protected def accountsByIds(ids: List[AccountId]): IO[SQLException, List[Account]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else
      for {
        rows   <- run(accountRows.filter(a => liftQuery(ids).contains(a.id)))
        assets <- run(query[AccountAsset].filter(a => liftQuery(ids).contains(a.accountId)).sortBy(_.idx))
        byAccount = assets.groupMap(_.accountId)(_.assetId)
      } yield rows.map(r => r.toAccount(byAccount.getOrElse(r.id, Nil)))

  protected def systemAccountId(role: AccountRole): IO[SQLException, Option[AccountId]] =
    run(accountRows.filter(_.role.exists(_ == lift(role))).map(_.id)).map(_.headOption)

  /** Every account RLS shows, with its supported assets in order. */
  protected def allAccounts: IO[SQLException, List[Account]] =
    for {
      rows   <- run(accountRows)
      assets <- run(query[AccountAsset].sortBy(_.idx))
      byAccount = assets.groupMap(_.accountId)(_.assetId)
    } yield rows.map(r => r.toAccount(byAccount.getOrElse(r.id, Nil)))
}
