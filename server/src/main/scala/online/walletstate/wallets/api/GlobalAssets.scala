package online.walletstate.wallets.api

import online.walletstate.common.paging.Page
import online.walletstate.icons.api.IconNotFound
import zio.*

/** Management of the global asset catalogue; every write runs in a system transaction inside `wallets`. */
trait GlobalAssets {
  def list(filter: AssetFilter): UIO[Page[Asset]]
  def create(data: NewAsset): IO[AssetIdentifierTaken | IconNotFound, Asset]
  def update(id: AssetId, edit: AssetEdit): IO[AssetNotFound | AssetTypeLocked | AssetIdentifierTaken | IconNotFound, Asset]
}
