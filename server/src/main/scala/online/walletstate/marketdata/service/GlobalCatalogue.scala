package online.walletstate.marketdata.service

import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.marketdata.domain.Catalogue
import online.walletstate.wallets.api.{AssetFilter, AssetKey, GlobalAssets}
import zio.*

/** Reads the whole global catalogue through `wallets.api`, retired assets included. */
final case class GlobalCatalogue(assets: GlobalAssets) {

  def read: UIO[Catalogue] = pages(None, Nil).map(Catalogue(_))

  private def pages(
      cursor: Option[Cursor[AssetKey]],
      read: List[online.walletstate.wallets.api.Asset]
  ): UIO[List[online.walletstate.wallets.api.Asset]] =
    assets
      .list(AssetFilter(None, Nil, None, includeRetired = true, PageRequest(AssetFilter.MaxLimit, cursor)))
      .flatMap { page =>
        val all = read ++ page.items
        page.next.flatMap(Cursor.decode[AssetKey]) match {
          case Some(next) => pages(Some(next), all)
          case None       => ZIO.succeed(all)
        }
      }
}
