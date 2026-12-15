package online.walletstate.wallets.assets.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.paging.Page
import online.walletstate.icons.api.{IconNotFound, Icons}
import online.walletstate.wallets.assets.db.AssetsQueries
import online.walletstate.wallets.api.*
import zio.*

trait AssetsService {
  def list(filter: AssetFilter): WalletIO[Nothing, Page[Asset]]
  def get(id: AssetId): WalletIO[AssetNotFound, Asset]
  def create(data: NewAsset): WalletIO[WalletAssetLimitReached | IconNotFound, Asset]
  def update(id: AssetId, edit: AssetEdit): WalletIO[AssetNotFound | GlobalAssetReadOnly | AssetTypeLocked | IconNotFound, Asset]

  def listGlobal(filter: AssetFilter): UIO[Page[Asset]]
  def createGlobal(data: NewAsset): IO[AssetIdentifierTaken | IconNotFound, Asset]
  def updateGlobal(id: AssetId, edit: AssetEdit): IO[AssetNotFound | AssetTypeLocked | AssetIdentifierTaken | IconNotFound, Asset]

  /** The ids among `ids` of assets the current transaction sees. Opens no transaction: it must run inside the caller's. */
  def visibleInTransaction(ids: List[AssetId]): UIO[Set[AssetId]]

  /** The assets among `ids` the current transaction sees. Opens no transaction: it must run inside the caller's. */
  def assetsInTransaction(ids: List[AssetId]): UIO[List[Asset]]

  /** The ids among `ids` of active global assets. Opens no transaction: it must run inside the caller's. */
  def activeGlobalInTransaction(ids: List[AssetId]): UIO[Set[AssetId]]

  /** The active global asset with the identifier. Opens no transaction: it must run inside the caller's. */
  def activeGlobalByIdentifierInTransaction(key: IdentifierKey, value: IdentifierValue): UIO[Option[AssetId]]
}

final case class AssetsServiceLive(quill: WalletStateQuill, ids: IdGenerator, walletAssets: WalletAssetsService, icons: Icons)
    extends AssetsService, AssetsQueries {

  def list(filter: AssetFilter): WalletIO[Nothing, Page[Asset]] =
    quill.inWallet(findAssets(filter)).orDie.map(page(_, filter))

  def get(id: AssetId): WalletIO[AssetNotFound, Asset] =
    quill.inWallet(assetById(id)).orDie.someOrFail(AssetNotFound(id))

  def create(data: NewAsset): WalletIO[WalletAssetLimitReached | IconNotFound, Asset] =
    for {
      ctx <- ZIO.service[WalletContext]
      _   <- icons.requireVisible(data.icon.toSet)
      id  <- ids.next[AssetId]
      asset = Asset.make(id, AssetScope.Wallet, Some(ctx.wallet), data)
      _ <- quill.inWallet[Any, WalletAssetLimitReached, Unit](insertAsset(asset).orDie *> walletAssets.enableNewCustomInTransaction(ctx.wallet, id))
    } yield asset

  def update(id: AssetId, edit: AssetEdit): WalletIO[AssetNotFound | GlobalAssetReadOnly | AssetTypeLocked | IconNotFound, Asset] =
    icons.requireVisible(edit.data.icon.toSet) *> quill.inWallet[Any, AssetNotFound | GlobalAssetReadOnly | AssetTypeLocked, Asset](
      for {
        current <- assetById(id).orDie.someOrFail(AssetNotFound(id))
        _       <- ZIO.fail(GlobalAssetReadOnly(id)).when(current.scope == AssetScope.Global)
        _       <- checkTypeChange(current, edit)
        updated = current.edited(edit)
        _ <- updateAsset(updated).orDie
      } yield updated
    )

  def listGlobal(filter: AssetFilter): UIO[Page[Asset]] =
    quill.global(findAssets(filter.copy(scope = Some(AssetScope.Global)))).orDie.map(page(_, filter))

  def createGlobal(data: NewAsset): IO[AssetIdentifierTaken | IconNotFound, Asset] =
    for {
      _  <- icons.requireGlobal(data.icon.toSet)
      id <- ids.next[AssetId]
      asset = Asset.make(id, AssetScope.Global, None, data)
      _ <- quill.global(lockGlobalCatalogue.orDie *> ensureFree(asset, None) *> insertAsset(asset).orDie)
    } yield asset

  def updateGlobal(id: AssetId, edit: AssetEdit): IO[AssetNotFound | AssetTypeLocked | AssetIdentifierTaken | IconNotFound, Asset] =
    icons.requireGlobal(edit.data.icon.toSet) *> quill.global[Any, AssetNotFound | AssetTypeLocked | AssetIdentifierTaken, Asset](
      for {
        _       <- lockGlobalCatalogue.orDie
        current <- assetById(id).orDie.someOrFail(AssetNotFound(id)).filterOrFail(_.scope == AssetScope.Global)(AssetNotFound(id))
        _       <- ZIO.fail(AssetTypeLocked(id)).when(current.`type` != edit.data.`type`)
        updated = current.edited(edit)
        _ <- ensureFree(updated, Some(id))
        _ <- updateAsset(updated).orDie
      } yield updated
    )

  def visibleInTransaction(ids: List[AssetId]): UIO[Set[AssetId]] = visibleAssetIds(ids).orDie.map(_.toSet)

  def assetsInTransaction(ids: List[AssetId]): UIO[List[Asset]] = assetsByIds(ids).orDie

  def activeGlobalInTransaction(ids: List[AssetId]): UIO[Set[AssetId]] = activeGlobalAssetIds(ids).orDie.map(_.toSet)

  def activeGlobalByIdentifierInTransaction(key: IdentifierKey, value: IdentifierValue): UIO[Option[AssetId]] =
    activeGlobalByIdentifier(key, value).orDie

  // A bond, fund or stock with terms, distributions or holdings keeps its type; an asset that is some bond's face asset cannot become a bond, and one
  // that is some distribution's payment asset cannot become a bond, a fund or a stock.
  private val Securities: Set[AssetType] = Set(AssetType.Bond, AssetType.Fund, AssetType.Stock)

  private def checkTypeChange(current: Asset, edit: AssetEdit): IO[AssetTypeLocked, Unit] = {
    val to = edit.data.`type`
    ZIO.when(current.`type` != to) {
      for {
        leaves      <- if (Securities.contains(current.`type`)) holdsSecurityData(current.id).orDie else ZIO.succeed(false)
        becomesBond <- if (to == AssetType.Bond) usedAsFaceAsset(current.id).orDie else ZIO.succeed(false)
        becomesPaid <- if (Securities.contains(to)) usedAsPaymentAsset(current.id).orDie else ZIO.succeed(false)
        _           <- ZIO.fail(AssetTypeLocked(current.id)).when(leaves || becomesBond || becomesPaid)
      } yield ()
    }.unit
  }

  private def ensureFree(asset: Asset, except: Option[AssetId]): IO[AssetIdentifierTaken, Unit] =
    takenIdentifier(asset.identifiers.toList.sortBy(_._1.value), except).orDie.flatMap {
      case Some((key, value)) => ZIO.fail(AssetIdentifierTaken(key, value))
      case None               => ZIO.unit
    }

  private def page(rows: List[(Asset, String)], filter: AssetFilter): Page[Asset] =
    Page.of(rows, filter.page)((a, sortKey) => AssetKey(sortKey, a.id)).map((a, _) => a)
}

object AssetsServiceLive {
  val layer = ZLayer.fromFunction(AssetsServiceLive.apply)
}
