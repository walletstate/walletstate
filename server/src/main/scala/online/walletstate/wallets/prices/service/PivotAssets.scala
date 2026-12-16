package online.walletstate.wallets.prices.service

import online.walletstate.wallets.api.{AssetId, IdentifierKey, IdentifierValue}
import online.walletstate.wallets.assets.service.AssetsService
import zio.*

/**
 * The pivot currencies as assets, in the configured order. They are looked up when first needed and kept once every one is found, so an administrator
 * can add a missing one later.
 */
final case class PivotAssets(config: PricesConfig, assets: AssetsService, found: Ref[Option[List[AssetId]]]) {
  private val key = IdentifierKey.from("iso4217")

  /**
   * Opens no transaction: it must run inside the caller's. A code never found keeps the lookup running on each conversion (by design, a small cost).
   */
  def inTransaction: UIO[List[AssetId]] =
    found.get.flatMap {
      case Some(all) => ZIO.succeed(all)
      case None      =>
        ZIO
          .foreach(config.pivots) { code =>
            ZIO.foreach(key.zip(IdentifierValue.from(code)))(assets.activeGlobalByIdentifierInTransaction(_, _)).map(_.flatten)
          }
          .flatMap { resolved =>
            val all = resolved.flatten
            found.set(Some(all)).when(resolved.forall(_.isDefined)).as(all)
          }
    }
}

object PivotAssets {
  val layer: ZLayer[PricesConfig & AssetsService, Nothing, PivotAssets] =
    ZLayer(
      for {
        config <- ZIO.service[PricesConfig]
        assets <- ZIO.service[AssetsService]
        found  <- Ref.make(Option.empty[List[AssetId]])
      } yield PivotAssets(config, assets, found)
    )
}
