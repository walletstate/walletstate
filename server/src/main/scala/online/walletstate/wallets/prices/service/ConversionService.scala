package online.walletstate.wallets.prices.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.prices.db.{DerivedPricesQueries, PricesQueries}
import online.walletstate.wallets.prices.domain.{Conversion, Quote}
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
}

object ConversionServiceLive {
  val layer = ZLayer.fromFunction(ConversionServiceLive.apply)
}
