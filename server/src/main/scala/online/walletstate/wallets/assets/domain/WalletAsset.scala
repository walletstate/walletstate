package online.walletstate.wallets.assets.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.WalletId
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.ValueCompanion
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.api.{Asset, AssetId, AssetScope, AssetView}
import online.walletstate.wallets.folders.domain.{FolderId, Positioned}
import zio.schema.{DeriveSchema, Schema}

opaque type AssetDisplayName = String

object AssetDisplayName extends ValueCompanion[String, AssetDisplayName](Constraint.text(maxLength = 64)) {
  given Example[AssetDisplayName] = Example.of("Гривня")
}

/**
 * An asset enabled in a wallet, as stored in `wallet_assets`; `assetScope` is the asset's, kept for the foreign key to the catalogue, and never
 * shown; `idx` is the position among the wallet assets of the same folder, kept by the server.
 */
final case class WalletAsset(
    walletId: WalletId,
    assetId: AssetId,
    assetScope: AssetScope,
    folderId: Option[FolderId],
    idx: Int,
    displayName: Option[AssetDisplayName],
    iconId: Option[IconId],
    isActive: Boolean
)

object WalletAsset {
  given Positioned[WalletAsset] = new Positioned[WalletAsset] {
    type Id = AssetId
    def id(a: WalletAsset): AssetId                    = a.assetId
    def withIdx(a: WalletAsset, idx: Int): WalletAsset = a.copy(idx = idx)
  }
}

/** A wallet asset with its catalogue asset; the wallet is never shown. */
final case class WalletAssetView(
    asset: AssetView,
    folder: Option[FolderId],
    idx: Int,
    displayName: Option[AssetDisplayName],
    icon: Option[IconId],
    isActive: Boolean
)

object WalletAssetView {
  def of(w: WalletAsset, asset: Asset): WalletAssetView =
    WalletAssetView(AssetView.of(asset), w.folderId, w.idx, w.displayName, w.iconId, w.isActive)

  given Schema[WalletAssetView] = DeriveSchema.gen[WalletAssetView]
}

/** An update body that passed validation. */
final case class WalletAssetEdit(folder: Option[FolderId], displayName: Option[AssetDisplayName], icon: Option[IconId])

final case class WalletAssetMove(folder: Option[FolderId], index: Int)

/** Pure rules for the order of wallet assets. */
object WalletAssetOrder {
  val MaxWalletAssets: Int = 500

  /** The list order: top level before folders, then `idx`. */
  def listing[A](items: List[(WalletAsset, A)]): List[(WalletAsset, A)] =
    items.sortBy((w, _) => (w.folderId.map(_.toLong).getOrElse(-1L), w.idx, w.assetId.toLong))

  /** The order of siblings within one folder. */
  def byPosition(w: WalletAsset): (Int, Long) = (w.idx, w.assetId.toLong)
}
