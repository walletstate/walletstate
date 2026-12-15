package online.walletstate.wallets.prices.service

import online.walletstate.wallets.api.{AssetId, IdentifierKey, IdentifierValue}
import online.walletstate.wallets.assets.service.AssetsService
import zio.*

/** The pivot currency as an asset. It is looked up when first needed and kept once found, so an administrator can add it later. */
final case class PivotAsset(config: PricesConfig, assets: AssetsService, found: Ref[Option[AssetId]]) {
  private val key   = IdentifierKey.from("iso4217")
  private val value = IdentifierValue.from(config.pivot)

  /** Opens no transaction: it must run inside the caller's. */
  def inTransaction: UIO[Option[AssetId]] =
    found.get.flatMap {
      case some @ Some(_) => ZIO.succeed(some)
      case None           =>
        ZIO.foreach(key.zip(value))(assets.activeGlobalByIdentifierInTransaction(_, _)).map(_.flatten).tap(asset => found.set(asset))
    }
}

object PivotAsset {
  val layer: ZLayer[PricesConfig & AssetsService, Nothing, PivotAsset] =
    ZLayer(
      for {
        config <- ZIO.service[PricesConfig]
        assets <- ZIO.service[AssetsService]
        found  <- Ref.make(Option.empty[AssetId])
      } yield PivotAsset(config, assets, found)
    )
}
