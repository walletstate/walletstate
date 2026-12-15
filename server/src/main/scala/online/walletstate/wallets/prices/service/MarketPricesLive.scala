package online.walletstate.wallets.prices.service

import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.paging.Page
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.prices.db.{PriceRecord, PricesQueries}
import zio.*

import java.sql.SQLException
import java.time.Instant
import java.time.temporal.ChronoUnit

/** Market prices: global rows written in system transactions, for the admin routes and for other modules. */
final case class MarketPricesLive(quill: WalletStateQuill, ids: IdGenerator, assets: AssetsService) extends MarketPrices, PricesQueries {

  def list(filter: PriceFilter): IO[AssetNotFound, Page[PriceView]] =
    quill
      .global[Any, AssetNotFound, List[PriceRecord]](
        for {
          visible <- assets.visibleInTransaction(List(filter.asset) ++ filter.counter)
          _       <- ZIO.foreachDiscard(List(filter.asset) ++ filter.counter)(a => ZIO.fail(AssetNotFound(a)).unless(visible.contains(a)))
          rows    <- storedRecords(filter.asset, filter.counter, filter.page).orDie
        } yield rows
      )
      .map(rows =>
        Page.of(rows, filter.page)(_.key).map(r =>
          PriceView(Some(PriceId.fromLong(r.ref)), r.baseId, r.quoteId, r.at, r.value, PriceSource.Market, None)
        )
      )

  def create(data: PriceData): IO[PriceAssetNotGlobal | PriceTaken, Price] =
    for {
      id <- ids.next[PriceId]
      price = Price(id, None, data.base, data.quote, micros(data.at), data.value)
      _ <- quill.global[Any, PriceAssetNotGlobal | PriceTaken, Unit](
        lockMarketPrices.orDie *> checkGlobal(List(data.base, data.quote)) *> taken(price)(insertPrice(price))
      )
    } yield price

  def update(id: PriceId, data: PriceData): IO[PriceNotFound | PriceAssetNotGlobal | PriceTaken, Price] =
    quill.global(
      for {
        _       <- lockMarketPrices.orDie
        current <- priceById(id).orDie.someOrFail(PriceNotFound(id))
        changed = List(data.base, data.quote).filterNot(a => a == current.baseId || a == current.quoteId)
        _ <- checkGlobal(changed)
        next = current.copy(baseId = data.base, quoteId = data.quote, at = micros(data.at), value = data.value)
        _ <- taken(next)(updatePrice(next))
      } yield next
    )

  def delete(id: PriceId): IO[PriceNotFound, Unit] =
    quill.global(priceById(id).orDie.someOrFail(PriceNotFound(id)) *> deletePrice(id).orDie)

  def upsert(prices: List[PriceData]): IO[PriceSameAsset | PriceAssetNotGlobal, List[Price]] =
    for {
      _     <- ZIO.foreachDiscard(prices)(p => ZIO.fail(PriceSameAsset(p.base)).when(p.base == p.quote))
      fresh <- ZIO.foreach(prices)(_ => ids.next[PriceId])
      saved <- quill.global[Any, PriceAssetNotGlobal, List[Price]](
        for {
          _     <- lockMarketPrices.orDie
          _     <- checkGlobal(prices.flatMap(p => List(p.base, p.quote)).distinct)
          saved <- ZIO.foreach(prices.zip(fresh)) { (data, id) =>
            val at = micros(data.at)
            marketPriceAt(data.base, data.quote, at).orDie.flatMap {
              case Some(existing) =>
                val next = existing.copy(value = data.value)
                updatePrice(next).orDie.as(next)
              case None =>
                val price = Price(id, None, data.base, data.quote, at, data.value)
                insertPrice(price).orDie.as(price)
            }
          }
        } yield saved
      )
    } yield saved

  private def checkGlobal(wanted: List[AssetId]): IO[PriceAssetNotGlobal, Unit] =
    assets.activeGlobalInTransaction(wanted).flatMap(found =>
      ZIO.foreachDiscard(wanted)(a => ZIO.fail(PriceAssetNotGlobal(a)).unless(found.contains(a)))
    )

  private def taken[A](p: Price)(io: IO[SQLException, A]): IO[PriceTaken, A] =
    io.catchAll(e => if (e.getSQLState == "23505") ZIO.fail(PriceTaken(p.baseId, p.quoteId, p.at)) else ZIO.die(e))

  private def micros(at: Instant): Instant = at.truncatedTo(ChronoUnit.MICROS)
}

object MarketPricesLive {
  val layer = ZLayer.fromFunction(MarketPricesLive.apply)
}
