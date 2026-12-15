package online.walletstate.wallets.assets.service

import online.walletstate.common.paging.Page
import online.walletstate.icons.api.IconNotFound
import online.walletstate.wallets.api.*
import zio.*

final case class GlobalAssetsLive(assets: AssetsService) extends GlobalAssets {
  def list(filter: AssetFilter): UIO[Page[Asset]]                            = assets.listGlobal(filter)
  def create(data: NewAsset): IO[AssetIdentifierTaken | IconNotFound, Asset] = assets.createGlobal(data)
  def update(id: AssetId, edit: AssetEdit): IO[AssetNotFound | AssetTypeLocked | AssetIdentifierTaken | IconNotFound, Asset] =
    assets.updateGlobal(id, edit)
}

object GlobalAssetsLive {
  val layer: ZLayer[AssetsService, Nothing, GlobalAssets] = ZLayer.fromFunction(GlobalAssetsLive.apply)
}
