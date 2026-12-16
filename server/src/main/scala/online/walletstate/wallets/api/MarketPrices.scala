package online.walletstate.wallets.api

import online.walletstate.common.paging.Page
import zio.*

/** Management of the global market prices; every write runs in a system transaction inside `wallets`. */
trait MarketPrices {
  def list(filter: MarketPriceFilter): IO[AssetNotFound, Page[PriceView]]
  def create(data: PriceData): IO[PriceAssetNotGlobal | PriceTaken, Price]
  def update(id: PriceId, data: PriceData): IO[PriceNotFound | PriceAssetNotGlobal | PriceTaken, Price]
  def delete(id: PriceId): IO[PriceNotFound, Unit]

  /** Writes the prices by `(base, quote, at)`: a new one is created, an existing one takes the new value. Repeating a call changes nothing. */
  def upsert(prices: List[PriceData]): IO[PriceSameAsset | PriceAssetNotGlobal, List[Price]]
}
