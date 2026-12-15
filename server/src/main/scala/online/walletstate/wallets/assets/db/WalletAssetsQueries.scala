package online.walletstate.wallets.assets.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.wallets.folders.domain.FolderId
import online.walletstate.wallets.api.*
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.assets.domain.{AssetDisplayName, WalletAsset}
import zio.*

import java.sql.SQLException

/** Wallet assets joined with the catalogue; the catalogue's `Asset` mapping comes from `AssetsQueries`. */
trait WalletAssetsQueries extends AssetsQueries {
  import quill.*

  /** Every wallet asset RLS shows, with its catalogue asset, in no particular order. */
  protected def allWalletAssets: IO[SQLException, List[(WalletAsset, Asset)]] =
    run(query[WalletAsset].join(query[Asset]).on((w, a) => w.assetId == a.id))

  protected def walletAssetWithAsset(id: AssetId): IO[SQLException, Option[(WalletAsset, Asset)]] =
    run(query[WalletAsset].filter(_.assetId == lift(id)).join(query[Asset]).on((w, a) => w.assetId == a.id)).map(_.headOption)

  protected def insertWalletAsset(w: WalletAsset): IO[SQLException, Unit] = run(query[WalletAsset].insertValue(lift(w))).unit

  protected def editWalletAssetRow(asset: AssetId, displayName: Option[AssetDisplayName], iconId: Option[IconId]): IO[SQLException, Unit] =
    run(query[WalletAsset].filter(_.assetId == lift(asset)).update(_.displayName -> lift(displayName), _.iconId -> lift(iconId))).unit

  protected def setWalletAssetActive(asset: AssetId, active: Boolean): IO[SQLException, Unit] =
    run(query[WalletAsset].filter(w => w.assetId == lift(asset) && w.isActive == lift(!active)).update(_.isActive -> lift(active))).unit

  protected def placeWalletAssetRow(w: WalletAsset): IO[SQLException, Unit] =
    run(query[WalletAsset].filter(_.assetId == lift(w.assetId)).update(_.folderId -> lift(w.folderId), _.idx -> lift(w.idx))).unit

  /** The wallet assets, disabled ones included, in any of the folders. */
  protected def assetIdsInFolders(folders: Set[FolderId]): IO[SQLException, List[AssetId]] =
    run(query[WalletAsset].filter(w => w.folderId.anyOf(lift(folders.toList.map(_.toLong)))).map(_.assetId))

  /** The ids among `ids` that are active wallet assets whose catalogue asset is active. */
  protected def enabledAssetIds(ids: List[AssetId]): IO[SQLException, List[AssetId]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else
      run(
        query[WalletAsset]
          .filter(w => w.isActive && liftQuery(ids).contains(w.assetId))
          .join(query[Asset])
          .on((w, a) => w.assetId == a.id)
          .filter((_, a) => a.isActive)
          .map((w, _) => w.assetId)
      )
}
