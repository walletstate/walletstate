package online.walletstate.wallets.management.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.api.AssetId
import online.walletstate.wallets.management.db.WalletsQueries
import zio.*

/** The reporting currency of the current wallet, as the wallet assets need it. */
trait DisplayAssets {

  /**
   * Reads the wallet's `display_asset_id` and holds the wallet row until the caller's transaction ends, so a concurrent change of the reporting
   * currency and a disable of that asset cannot both succeed. Opens no transaction: it must run inside the caller's wallet transaction.
   */
  def lockInTransaction: WalletIO[Nothing, Option[AssetId]]

  /** The reporting currency of the current wallet, if it has one. */
  def current: WalletIO[Nothing, Option[AssetId]]

  /** As `current`. Opens no transaction: it must run inside the caller's wallet transaction. */
  def currentInTransaction: WalletIO[Nothing, Option[AssetId]]
}

final case class DisplayAssetsLive(quill: WalletStateQuill) extends DisplayAssets, WalletsQueries {
  def lockInTransaction: WalletIO[Nothing, Option[AssetId]] =
    ZIO.serviceWithZIO[WalletContext](ctx => lockDisplayAsset(ctx.wallet).orDie)

  def current: WalletIO[Nothing, Option[AssetId]] = quill.inWallet(currentInTransaction)

  def currentInTransaction: WalletIO[Nothing, Option[AssetId]] =
    ZIO.serviceWithZIO[WalletContext](ctx => walletById(ctx.wallet).orDie.map(_.flatMap(_.displayAssetId)))
}

object DisplayAssetsLive {
  val layer = ZLayer.fromFunction(DisplayAssetsLive.apply)
}
