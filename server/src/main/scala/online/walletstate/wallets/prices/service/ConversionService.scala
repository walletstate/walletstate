package online.walletstate.wallets.prices.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.values.Zone
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.prices.db.{DerivedPricesQueries, DerivedRow, PricesQueries, StoredQuote}
import online.walletstate.wallets.prices.domain.{Conversion, DayEnd, PriceSeries, Quote, ScopedQuotes, Valued}
import zio.*

import java.time.Instant

/** Loads the latest price of every pair a conversion can use, then applies the pure rule. */
final case class ConversionServiceLive(quill: WalletStateQuill, assets: AssetsService, accounts: AccountsService, pivots: PivotAssets)
    extends Prices,
      PricesQueries,
      DerivedPricesQueries {

  def convert(at: Instant, into: AssetId, holdings: List[Holding], scope: PriceScope): WalletIO[AssetNotFound, List[ConvertedAmount]] =
    quill
      .inWallet[Any, AssetNotFound, (List[AssetId], ScopedQuotes)](
        for {
          visible <- assets.visibleInTransaction(List(into))
          _       <- ZIO.fail(AssetNotFound(into)).unless(visible.contains(into))
          p       <- pivots.inTransaction
          pairs = holdings.map(_.asset).distinct.flatMap(Conversion.pairsNeeded(_, into, p)).distinct
          conversion <- accounts.conversionAccountInTransaction
          stored     <- latestStored(at, pairs).orDie
          derived    <- latestDerived(conversion, at, pairs).orDie
          quotes     <- scoped(scope, pairs, toQuotes(stored, derived))
        } yield (p, quotes)
      )
      .map { (p, quotes) =>
        holdings.map { h =>
          def by(prices: List[Quote]) = Conversion.convert(h.amount, h.asset, into, at, p, prices)
          val valued                  = Valued.of(by(quotes.counted), quotes.fallback.flatMap(by))
          ConvertedAmount(h.asset, h.amount, valued.value, valued.ownPriced)
        }
      }

  def convertDays(
      now: Instant,
      zone: Zone,
      into: AssetId,
      holdings: List[DayHolding],
      scope: PriceScope
  ): WalletIO[AssetNotFound, List[ConvertedAmount]] =
    quill
      .inWallet[Any, AssetNotFound, (List[AssetId], ScopedQuotes)](
        for {
          visible <- assets.visibleInTransaction(List(into))
          _       <- ZIO.fail(AssetNotFound(into)).unless(visible.contains(into))
          p       <- pivots.inTransaction
          quotes  <- if (holdings.isEmpty) ZIO.succeed(ScopedQuotes.all(Nil)) else spanQuotes(now, zone, into, holdings, p, scope)
        } yield (p, quotes)
      )
      .map { (p, quotes) =>
        val counted  = PriceSeries(quotes.counted)
        val fallback = quotes.fallback.map(PriceSeries(_))
        holdings.map { h =>
          val at                      = DayEnd.instant(h.day, zone.zoneId, now)
          def by(series: PriceSeries) = series.convert(h.amount, h.asset, into, at, p)
          val valued                  = Valued.of(by(counted), fallback.flatMap(by))
          ConvertedAmount(h.asset, h.amount, valued.value, valued.ownPriced)
        }
      }

  // The last price before the span and the last one of each local day in it; a span that starts after `now` reads from `now`, because nothing
  // later than `now` is ever used.
  private def spanQuotes(now: Instant, zone: Zone, into: AssetId, holdings: List[DayHolding], pivotAssets: List[AssetId], scope: PriceScope) =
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
      quotes     <- scoped(scope, pairs, toQuotes(before ++ inside, derivedOld ++ derivedIn))
    } yield quotes

  private def toQuotes(stored: List[StoredQuote], derived: List[DerivedRow]): List[Quote] =
    stored.map(s => Quote(s.baseId, s.quoteId, s.at, if (s.market) PriceSource.Market else PriceSource.Manual, s.value.value)) ++
      derived.map(d => Quote(d.baseId, d.quoteId, d.at, PriceSource.Derived, d.value.value))

  // A retired asset of the catalogue is still a global one.
  private def scoped(scope: PriceScope, pairs: List[(AssetId, AssetId)], quotes: List[Quote]): UIO[ScopedQuotes] =
    scope match {
      case PriceScope.All    => ZIO.succeed(ScopedQuotes.all(quotes))
      case PriceScope.Market =>
        assets
          .assetsInTransaction(pairs.map(_._1).distinct)
          .map(found => ScopedQuotes.market(quotes, found.filter(_.scope == AssetScope.Global).map(_.id).toSet))
    }
}

object ConversionServiceLive {
  val layer = ZLayer.fromFunction(ConversionServiceLive.apply)
}
