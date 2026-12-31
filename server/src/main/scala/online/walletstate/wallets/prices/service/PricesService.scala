package online.walletstate.wallets.prices.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.paging.Page
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.{AssetsService, WalletAssetsService}
import online.walletstate.wallets.management.service.{DisplayAssets, WalletZones}
import online.walletstate.wallets.prices.db.{DerivedPricesQueries, DerivedRow, PriceRecord, PricesQueries, StoredQuote}
import online.walletstate.wallets.prices.domain.*
import zio.*

import java.sql.SQLException
import java.time.Instant
import java.time.temporal.ChronoUnit

/** The prices of the current wallet: its manual prices, and the read of all sources. */
trait PricesService {
  def list(filter: PriceFilter): WalletIO[AssetNotFound, Page[PriceView]]
  def series(filter: PriceSeriesFilter): WalletIO[AssetNotFound, PriceSeriesView]
  def create(data: PriceData): WalletIO[PriceAssetNotEnabled | PriceTaken, Price]
  def update(id: PriceId, data: PriceData): WalletIO[PriceNotFound | PriceAssetNotEnabled | PriceTaken, Price]
  def delete(id: PriceId): WalletIO[PriceNotFound, Unit]
}

final case class PricesServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    assets: AssetsService,
    walletAssets: WalletAssetsService,
    accounts: AccountsService,
    zones: WalletZones,
    displayAssets: DisplayAssets,
    pivots: PivotAssets
) extends PricesService,
      PricesQueries,
      DerivedPricesQueries {

  def list(filter: PriceFilter): WalletIO[AssetNotFound, Page[PriceView]] =
    quill.inWallet[Any, AssetNotFound, List[PriceRecord]](
      for {
        visible    <- assets.visibleInTransaction(List(filter.asset) ++ filter.counter)
        _          <- ZIO.foreachDiscard(List(filter.asset) ++ filter.counter)(a => ZIO.fail(AssetNotFound(a)).unless(visible.contains(a)))
        conversion <- accounts.conversionAccountInTransaction
        market = filter.sources.contains(PriceSource.Market)
        manual = filter.sources.contains(PriceSource.Manual)
        stored <-
          if (market || manual) storedRecords(filter.asset, filter.counter, market, manual, filter.page).orDie else ZIO.succeed(Nil)
        derived <-
          if (filter.sources.contains(PriceSource.Derived)) derivedRecords(conversion, filter.asset, filter.counter, filter.page).orDie
          else ZIO.succeed(Nil)
      } yield merged(stored ++ derived, filter)
    ).map(rows => Page.of(rows, filter.page)(_.key).map(view))

  def series(filter: PriceSeriesFilter): WalletIO[AssetNotFound, PriceSeriesView] =
    quill.inWallet[WalletContext, AssetNotFound, PriceSeriesView](
      for {
        named      <- ZIO.succeed(filter.asset :: filter.counter.toList)
        visible    <- assets.visibleInTransaction(named)
        _          <- ZIO.foreachDiscard(named)(a => ZIO.fail(AssetNotFound(a)).unless(visible.contains(a)))
        now        <- WalletStateClock.now
        zone       <- zones.inTransaction
        conversion <- accounts.conversionAccountInTransaction
        pairs      <- pricedPairs(conversion, filter.asset, now)
        counter    <- filter.counter.fold(defaultCounter(pairs, filter.sources))(c => ZIO.some(c))
        today = now.atZone(zone.zoneId).toLocalDate
        to    = filter.to.filter(_.isBefore(today)).getOrElse(today)
        from  = filter.from.orElse(
          pairs
            .filter(p => counter.contains(p.counter) && filter.sources.contains(p.source))
            .flatMap(_.firstAt.map(_.atZone(zone.zoneId).toLocalDate))
            .minByOption(_.toEpochDay)
        )
        period = from.filterNot(_.isAfter(to)).map(SeriesPeriod(_, to))
        step   = PriceHistory.step(period)
        found <- counter.zip(period).fold(ZIO.succeed((Option.empty[PriceOpening], List.empty[PricePoint]))) { (c, p) =>
          val start = p.from.atStartOfDay(zone.zoneId).toInstant.minus(1, ChronoUnit.MICROS)
          val until = DayEnd.instant(p.to, zone.zoneId, now)
          val both  = List((filter.asset, c), (c, filter.asset))
          for {
            before <-
              if (filter.from.isEmpty) ZIO.succeed(Nil)
              else observed(latestStored(start, both), latestDerived(conversion, start, both))
            inside <- observed(storedInSpan(start, until, zone, both), derivedInSpan(conversion, start, until, zone, both))
          } yield (
            PriceHistory.opening(filter.asset, filter.sources, before),
            PriceHistory.points(filter.asset, filter.sources, step, p, zone.zoneId, inside)
          )
        }
      } yield PriceSeriesView(
        filter.asset,
        counter,
        PriceHistory.counters(pairs),
        PriceHistory.sources(pairs),
        step,
        period,
        found._1,
        found._2
      )
    )

  private def pricedPairs(conversion: AccountId, asset: AssetId, until: Instant): UIO[List[PricedPair]] =
    for {
      stored  <- storedPairs(asset, until).orDie
      derived <- derivedPairs(conversion, asset, until).orDie
    } yield stored.map(s => PricedPair(s.other, if (s.market) PriceSource.Market else PriceSource.Manual, s.firstAt, s.newestAt)) ++
      derived.map(d => PricedPair(d.other, PriceSource.Derived, d.firstAt, d.newestAt))

  private def defaultCounter(pairs: List[PricedPair], sources: Set[PriceSource]): WalletIO[Nothing, Option[AssetId]] =
    if (pairs.isEmpty) ZIO.none
    else
      for {
        reporting <- displayAssets.currentInTransaction
        pivot     <- pivots.inTransaction
      } yield PriceHistory.defaultCounter(pairs, sources, reporting.toList ++ pivot)

  private def observed(stored: IO[SQLException, List[StoredQuote]], derived: IO[SQLException, List[DerivedRow]]): UIO[List[Observation]] =
    stored.zip(derived).orDie.map { (s, d) =>
      s.map(q => Observation(Quote(q.baseId, q.quoteId, q.at, if (q.market) PriceSource.Market else PriceSource.Manual, q.value.value), None)) ++
        d.map(r => Observation(Quote(r.baseId, r.quoteId, r.at, PriceSource.Derived, r.value.value), Some(r.entryId)))
    }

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
