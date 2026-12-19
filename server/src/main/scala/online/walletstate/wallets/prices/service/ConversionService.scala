package online.walletstate.wallets.prices.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.values.Zone
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.prices.db.{DerivedPricesQueries, PricesQueries}
import online.walletstate.wallets.prices.domain.{Conversion, DayEnd, PriceSeries, Quote}
import zio.*

import java.time.Instant

/** Loads the latest price of every pair a conversion can use, then applies the pure rule. */
final case class ConversionServiceLive(quill: WalletStateQuill, assets: AssetsService, accounts: AccountsService, pivots: PivotAssets)
    extends Prices,
      PricesQueries,
      DerivedPricesQueries {

  def convert(at: Instant, into: AssetId, holdings: List[Holding]): WalletIO[AssetNotFound, List[ConvertedAmount]] =
    quill
      .inWallet[Any, AssetNotFound, (List[AssetId], List[Quote])](
        for {
          visible <- assets.visibleInTransaction(List(into))
          _       <- ZIO.fail(AssetNotFound(into)).unless(visible.contains(into))
          p       <- pivots.inTransaction
          pairs = holdings.map(_.asset).distinct.flatMap(Conversion.pairsNeeded(_, into, p)).distinct
          conversion <- accounts.conversionAccountInTransaction
          stored     <- latestStored(at, pairs).orDie
          derived    <- latestDerived(conversion, at, pairs).orDie
          quotes = stored.map(s => Quote(s.baseId, s.quoteId, s.at, if (s.market) PriceSource.Market else PriceSource.Manual, s.value.value)) ++
            derived.map(d => Quote(d.baseId, d.quoteId, d.at, PriceSource.Derived, d.value.value))
        } yield (p, quotes)
      )
      .map((p, quotes) =>
        holdings.map(h => ConvertedAmount(h.asset, h.amount, Conversion.convert(h.amount, h.asset, into, at, p, quotes)))
      )

  def convertDays(now: Instant, zone: Zone, into: AssetId, holdings: List[DayHolding]): WalletIO[AssetNotFound, List[ConvertedAmount]] =
    quill
      .inWallet[Any, AssetNotFound, (List[AssetId], PriceSeries)](
        for {
          visible <- assets.visibleInTransaction(List(into))
          _       <- ZIO.fail(AssetNotFound(into)).unless(visible.contains(into))
          p       <- pivots.inTransaction
          series  <- if (holdings.isEmpty) ZIO.succeed(PriceSeries(Nil)) else seriesOf(now, zone, into, holdings, p)
        } yield (p, series)
      )
      .map((p, series) =>
        holdings.map { h =>
          val at = DayEnd.instant(h.day, zone.zoneId, now)
          ConvertedAmount(h.asset, h.amount, series.convert(h.amount, h.asset, into, at, p))
        }
      )

  // The last price before the span and the last one of each local day in it; a span that starts after `now` reads from `now`, because nothing
  // later than `now` is ever used.
  private def seriesOf(now: Instant, zone: Zone, into: AssetId, holdings: List[DayHolding], pivotAssets: List[AssetId]) =
    for {
      pairs <- ZIO.succeed(holdings.map(_.asset).distinct.flatMap(Conversion.pairsNeeded(_, into, pivotAssets)).distinct)
      first = holdings.map(_.day).minBy(_.toEpochDay)
      last  = holdings.map(_.day).maxBy(_.toEpochDay)
      begin = List(first.atStartOfDay(zone.zoneId).toInstant, now).min
      until = DayEnd.instant(last, zone.zoneId, now)
      conversion <- accounts.conversionAccountInTransaction
      before     <- latestStored(begin, pairs).orDie
      inside     <- storedInSpan(begin, until, zone, pairs).orDie
      derivedOld <- latestDerived(conversion, begin, pairs).orDie
      derivedIn  <- derivedInSpan(conversion, begin, until, zone, pairs).orDie
    } yield PriceSeries(
      (before ++ inside).map(s => Quote(s.baseId, s.quoteId, s.at, if (s.market) PriceSource.Market else PriceSource.Manual, s.value.value)) ++
        (derivedOld ++ derivedIn).map(d => Quote(d.baseId, d.quoteId, d.at, PriceSource.Derived, d.value.value))
    )
}

object ConversionServiceLive {
  val layer = ZLayer.fromFunction(ConversionServiceLive.apply)
}
