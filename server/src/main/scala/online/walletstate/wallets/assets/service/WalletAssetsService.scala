package online.walletstate.wallets.assets.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import online.walletstate.icons.api.{IconNotFound, Icons}
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.db.WalletAssetsQueries
import online.walletstate.wallets.assets.domain.*
import online.walletstate.wallets.folders.domain.{FolderId, FolderKind, Positions}
import online.walletstate.wallets.folders.service.FoldersService
import online.walletstate.wallets.management.service.DisplayAssets
import zio.*

trait WalletAssetsService {
  def list: WalletIO[Nothing, List[WalletAssetView]]
  def enable(asset: AssetId): WalletIO[AssetNotFound | WalletAssetLimitReached, WalletAssetView]
  def update(asset: AssetId, edit: WalletAssetEdit): WalletIO[WalletAssetNotFound | WalletAssetFolderNotFound | IconNotFound, WalletAssetView]
  def move(asset: AssetId, to: WalletAssetMove): WalletIO[WalletAssetNotFound | WalletAssetFolderNotFound, WalletAssetView]
  def disable(asset: AssetId): WalletIO[WalletAssetNotFound | DisplayAssetCannotBeDisabled, WalletAssetView]

  /**
   * The ids among `ids` that are active wallet assets of the current wallet with an active catalogue asset. Opens no transaction: it must run inside
   * the caller's wallet transaction.
   */
  def enabledInTransaction(ids: List[AssetId]): UIO[Set[AssetId]]

  /**
   * The wallet assets of the current wallet, disabled ones included, in any of the folders. Opens no transaction: it must run inside the caller's.
   */
  def inFoldersInTransaction(folders: Set[FolderId]): UIO[Set[AssetId]]

  /**
   * Enables a custom asset just created in `wallet`, last at the top level. Opens no transaction: it must run inside the caller's wallet transaction.
   */
  def enableNewCustomInTransaction(wallet: WalletId, asset: AssetId): IO[WalletAssetLimitReached, Unit]
}

final case class WalletAssetsServiceLive(quill: WalletStateQuill, folders: FoldersService, displayAssets: DisplayAssets, icons: Icons)
    extends WalletAssetsService,
      WalletAssetsQueries {

  def list: WalletIO[Nothing, List[WalletAssetView]] =
    quill.inWallet(allWalletAssets).orDie.map(rows => WalletAssetOrder.listing(rows).map((w, a) => WalletAssetView.of(w, a)))

  def enable(asset: AssetId): WalletIO[AssetNotFound | WalletAssetLimitReached, WalletAssetView] =
    for {
      ctx  <- ZIO.service[WalletContext]
      view <- quill.inWallet[Any, AssetNotFound | WalletAssetLimitReached, WalletAssetView](
        for {
          _       <- folders.lockTreeInTransaction(FolderKind.Assets)
          current <- allWalletAssets.orDie
          result  <- enabled(ctx.wallet, asset, current)
        } yield WalletAssetView.of(result._1, result._2)
      )
    } yield view

  def update(asset: AssetId, edit: WalletAssetEdit): WalletIO[WalletAssetNotFound | WalletAssetFolderNotFound | IconNotFound, WalletAssetView] =
    icons.requireVisible(edit.icon.toSet) *> quill.inWallet[WalletContext, WalletAssetNotFound | WalletAssetFolderNotFound, WalletAssetView](
      for {
        _     <- folders.lockTreeInTransaction(FolderKind.Assets)
        all   <- allWalletAssets.orDie
        found <- ZIO.fromOption(all.find(_._1.assetId == asset)).orElseFail(WalletAssetNotFound(asset))
        (row, _) = found
        moved    = edit.folder != row.folderId
        _ <- checkFolder(edit.folder).when(moved)
        rows = all.map(_._1)
        _ <- editWalletAssetRow(asset, edit.displayName, edit.icon).orDie
        _ <- placeWalletAssetRow(row.copy(folderId = edit.folder, idx = rows.count(_.folderId == edit.folder))).orDie.when(moved)
        before = rows.map(r => r.assetId -> r.idx).toMap
        _    <- ZIO.foreachDiscard(departing(rows, row).filter(r => !before.get(r.assetId).contains(r.idx)))(placeWalletAssetRow(_).orDie).when(moved)
        view <- viewOf(asset)
      } yield view
    )

  def move(asset: AssetId, to: WalletAssetMove): WalletIO[WalletAssetNotFound | WalletAssetFolderNotFound, WalletAssetView] =
    quill.inWallet(
      for {
        _     <- folders.lockTreeInTransaction(FolderKind.Assets)
        all   <- allWalletAssets.orDie
        found <- ZIO.fromOption(all.find(_._1.assetId == asset)).orElseFail(WalletAssetNotFound(asset))
        (row, _) = found
        _ <- checkFolder(to.folder)
        rows   = all.map(_._1)
        target = rows.filter(_.folderId == to.folder).sortBy(WalletAssetOrder.byPosition)
        placed = Positions.placeAt(target, row.copy(folderId = to.folder), to.index)
        left   = if (row.folderId == to.folder) Nil else departing(rows, row)
        before = rows.map(r => r.assetId -> r).toMap
        _ <- ZIO.foreachDiscard((left ++ placed).filter(r => before.get(r.assetId).exists(b => b.folderId != r.folderId || b.idx != r.idx)))(
          placeWalletAssetRow(_).orDie
        )
        view <- viewOf(asset)
      } yield view
    )

  def disable(asset: AssetId): WalletIO[WalletAssetNotFound | DisplayAssetCannotBeDisabled, WalletAssetView] =
    quill.inWallet(
      for {
        _       <- viewOf(asset)
        display <- displayAssets.lockInTransaction
        _       <- ZIO.fail(DisplayAssetCannotBeDisabled(asset)).when(display.contains(asset))
        _       <- setWalletAssetActive(asset, active = false).orDie
        view    <- viewOf(asset)
      } yield view
    )

  private def viewOf(asset: AssetId): IO[WalletAssetNotFound, WalletAssetView] =
    walletAssetWithAsset(asset).orDie.someOrFail(WalletAssetNotFound(asset)).map((w, a) => WalletAssetView.of(w, a))

  def enabledInTransaction(ids: List[AssetId]): UIO[Set[AssetId]] = enabledAssetIds(ids).orDie.map(_.toSet)

  def inFoldersInTransaction(folders: Set[FolderId]): UIO[Set[AssetId]] = assetIdsInFolders(folders).orDie.map(_.toSet)

  def enableNewCustomInTransaction(wallet: WalletId, asset: AssetId): IO[WalletAssetLimitReached, Unit] =
    for {
      _       <- folders.lockTreeInTransaction(FolderKind.Assets)
      current <- allWalletAssets.orDie
      _       <- appendNew(wallet, asset, AssetScope.Wallet, current.map(_._1))
    } yield ()

  // An active wallet asset stays as it is, even when its catalogue asset is retired; a disabled or new one needs an active catalogue asset.
  private def enabled(
      wallet: WalletId,
      asset: AssetId,
      current: List[(WalletAsset, Asset)]
  ): IO[AssetNotFound | WalletAssetLimitReached, (WalletAsset, Asset)] =
    current.find(_._1.assetId == asset) match {
      case Some((w, a)) if w.isActive => ZIO.succeed((w, a))
      case Some((w, a))               =>
        ZIO.fail(AssetNotFound(asset)).unless(a.isActive) *> setWalletAssetActive(asset, active = true).orDie.as((w.copy(isActive = true), a))
      case None =>
        for {
          catalogue <- assetById(asset).orDie.someOrFail(AssetNotFound(asset)).filterOrFail(_.isActive)(AssetNotFound(asset))
          created   <- appendNew(wallet, asset, catalogue.scope, current.map(_._1))
        } yield (created, catalogue)
    }

  // Inserts a new wallet asset last at the top level; the tree lock is held by the caller.
  private def appendNew(wallet: WalletId, asset: AssetId, scope: AssetScope, current: List[WalletAsset]): IO[WalletAssetLimitReached, WalletAsset] =
    for {
      _ <- ZIO.fail(WalletAssetLimitReached(WalletAssetOrder.MaxWalletAssets)).when(current.size >= WalletAssetOrder.MaxWalletAssets)
      row = WalletAsset(wallet, asset, scope, None, current.count(_.folderId.isEmpty), None, None, isActive = true)
      _ <- insertWalletAsset(row).orDie
    } yield row

  // The wallet assets left in the folder `row` departs from, renumbered.
  private def departing(rows: List[WalletAsset], row: WalletAsset): List[WalletAsset] =
    Positions.renumber(rows.filter(r => r.folderId == row.folderId && r.assetId != row.assetId).sortBy(WalletAssetOrder.byPosition))

  private def checkFolder(folder: Option[FolderId]): IO[WalletAssetFolderNotFound, Unit] =
    ZIO.foreachDiscard(folder)(f =>
      folders.kindInTransaction(f).flatMap(kind => ZIO.fail(WalletAssetFolderNotFound(f)).unless(kind.contains(FolderKind.Assets)))
    )
}

object WalletAssetsServiceLive {
  val layer = ZLayer.fromFunction(WalletAssetsServiceLive.apply)
}
