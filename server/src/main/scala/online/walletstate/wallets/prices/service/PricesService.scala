package online.walletstate.wallets.prices.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.paging.Page
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.{AssetsService, WalletAssetsService}
import online.walletstate.wallets.prices.db.{DerivedPricesQueries, PriceRecord, PricesQueries}
import zio.*

import java.sql.SQLException
import java.time.Instant
import java.time.temporal.ChronoUnit

/** The prices of the current wallet: its manual prices, and the read of all sources. */
trait PricesService {
  def list(filter: PriceFilter): WalletIO[AssetNotFound, Page[PriceView]]
  def create(data: PriceData): WalletIO[PriceAssetNotEnabled | PriceTaken, Price]
  def update(id: PriceId, data: PriceData): WalletIO[PriceNotFound | PriceAssetNotEnabled | PriceTaken, Price]
  def delete(id: PriceId): WalletIO[PriceNotFound, Unit]
}

final case class PricesServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    assets: AssetsService,
    walletAssets: WalletAssetsService,
    accounts: AccountsService
) extends PricesService,
      PricesQueries,
      DerivedPricesQueries {

  def list(filter: PriceFilter): WalletIO[AssetNotFound, Page[PriceView]] =
    quill.inWallet[Any, AssetNotFound, List[PriceRecord]](
      for {
        visible    <- assets.visibleInTransaction(List(filter.asset) ++ filter.counter)
        _          <- ZIO.foreachDiscard(List(filter.asset) ++ filter.counter)(a => ZIO.fail(AssetNotFound(a)).unless(visible.contains(a)))
        conversion <- accounts.conversionAccountInTransaction
        stored     <- storedRecords(filter.asset, filter.counter, filter.page).orDie
        derived    <- derivedRecords(conversion, filter.asset, filter.counter, filter.page).orDie
      } yield merged(stored ++ derived, filter)
    ).map(rows => Page.of(rows, filter.page)(_.key).map(view))

  def create(data: PriceData): WalletIO[PriceAssetNotEnabled | PriceTaken, Price] =
    for {
      ctx <- ZIO.service[WalletContext]
      id  <- ids.next[PriceId]
      price = Price(id, Some(ctx.wallet), data.base, data.quote, micros(data.at), data.value)
      _ <- quill.inWallet[Any, PriceAssetNotEnabled | PriceTaken, Unit](checkEnabled(List(data.base, data.quote)) *> taken(price)(insertPrice(price)))
    } yield price

  def update(id: PriceId, data: PriceData): WalletIO[PriceNotFound | PriceAssetNotEnabled | PriceTaken, Price] =
    quill.inWallet(
      for {
        current <- ownPrice(id)
        changed = List(data.base, data.quote).filterNot(a => a == current.baseId || a == current.quoteId)
        _ <- checkEnabled(changed)
        next = current.copy(baseId = data.base, quoteId = data.quote, at = micros(data.at), value = data.value)
        _ <- taken(next)(updatePrice(next))
      } yield next
    )

  def delete(id: PriceId): WalletIO[PriceNotFound, Unit] =
    quill.inWallet(ownPrice(id) *> deletePrice(id).orDie)

  // Newest first for a forward page, oldest first for a backward one; one row more than the page holds.
  private def merged(rows: List[PriceRecord], filter: PriceFilter): List[PriceRecord] = {
    val backward = filter.page.cursor.exists(_.direction == online.walletstate.common.paging.Direction.Backward)
    val sorted   = rows.sortBy(_.key)
    (if (backward) sorted else sorted.reverse).take(filter.page.limit + 1)
  }

  private def view(r: PriceRecord): PriceView = {
    val source = r.sourceRank match {
      case 0 => PriceSource.Market
      case 1 => PriceSource.Derived
      case _ => PriceSource.Manual
    }
    val derived = source == PriceSource.Derived
    PriceView(
      Option.unless(derived)(PriceId.fromLong(r.ref)),
      r.baseId,
      r.quoteId,
      r.at,
      r.value,
      source,
      Option.when(derived)(EntryId.fromLong(r.ref))
    )
  }

  // A market price is as good as missing for a wallet: it cannot be changed here.
  private def ownPrice(id: PriceId): ZIO[WalletContext, PriceNotFound, Price] =
    ZIO.serviceWithZIO[WalletContext](ctx =>
      priceById(id).orDie.someOrFail(PriceNotFound(id)).filterOrFail(_.walletId.contains(ctx.wallet))(PriceNotFound(id))
    )

  // Assets a request keeps as they were are not checked again, so a price stays editable after its asset is disabled.
  private def checkEnabled(wanted: List[AssetId]): IO[PriceAssetNotEnabled, Unit] =
    walletAssets.enabledInTransaction(wanted).flatMap(found =>
      ZIO.foreachDiscard(wanted)(a => ZIO.fail(PriceAssetNotEnabled(a)).unless(found.contains(a)))
    )

  private def taken[A](p: Price)(io: IO[SQLException, A]): IO[PriceTaken, A] =
    io.catchAll(e => if (e.getSQLState == "23505") ZIO.fail(PriceTaken(p.baseId, p.quoteId, p.at)) else ZIO.die(e))

  private def micros(at: Instant): Instant = at.truncatedTo(ChronoUnit.MICROS)
}

object PricesServiceLive {
  val layer = ZLayer.fromFunction(PricesServiceLive.apply)
}
