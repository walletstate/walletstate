package online.walletstate.wallets.prices.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.time.WalletStateClock

import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.entries.domain.Total
import online.walletstate.wallets.entries.service.EntriesService
import online.walletstate.wallets.management.service.DisplayAssets
import online.walletstate.wallets.prices.domain.*
import zio.*

import java.math.BigDecimal as JBigDecimal
import java.time.Instant

trait ValuationService {
  def valuation(at: Option[Instant], in: Option[AssetId], scope: PriceScope): WalletIO[ValuationAssetRequired | AssetNotFound, Valuation]
}

/** The balances of the asset and liability accounts in one asset: per account, in total, and what has no price. */
final case class ValuationServiceLive(
    displayAssets: DisplayAssets,
    accounts: AccountsService,
    entries: EntriesService,
    assets: AssetsService,
    prices: Prices
) extends ValuationService {

  def valuation(at: Option[Instant], in: Option[AssetId], scope: PriceScope): WalletIO[ValuationAssetRequired | AssetNotFound, Valuation] =
    for {
      now     <- WalletStateClock.now
      display <- displayAssets.current
      target  <- ZIO.fromOption(in.orElse(display)).orElseFail(ValuationAssetRequired())
      _       <- assets.get(target)
      when = at.getOrElse(now)
      all      <- accounts.list
      balances <- entries.balances(Some(when), None).catchAll(e => ZIO.dieMessage(e.message))
      counted = all.filter(a => a.`type` == AccountType.Asset || a.`type` == AccountType.Liability).map(_.id).toSet
      held    = balances.filter(b => counted.contains(b.account))
      converted <- prices.convert(when, target, held.map(b => Holding(b.asset, b.amount.value)), scope)
    } yield assemble(target, when, held.map(_.account).zip(converted))

  private def add(a: BigDecimal, b: BigDecimal): BigDecimal = BigDecimal(a.bigDecimal.add(b.bigDecimal))

  private def sum(values: List[BigDecimal]): BigDecimal = values.foldLeft(BigDecimal(JBigDecimal.ZERO))(add)

  private def unconverted(items: List[ConvertedAmount]): List[UnconvertedAmount] =
    items
      .filter(_.value.isEmpty)
      .groupBy(_.asset)
      .toList
      .sortBy(_._1.toLong)
      .map((asset, xs) => UnconvertedAmount(asset, Total.unchecked(sum(xs.map(_.amount)))))

  private def ownPriced(items: List[ConvertedAmount]): List[AssetId] =
    items.filter(_.ownPriced).groupBy(_.asset).toList.collect { case (asset, xs) if sum(xs.map(_.amount)).signum != 0 => asset }.sortBy(_.toLong)

  private def valued(items: List[ConvertedAmount]): List[ValuedAmount] =
    items.filter(_.amount.signum != 0).sortBy(_.asset.toLong).map(i => ValuedAmount(i.asset, Total.unchecked(i.amount), i.value.map(Total.unchecked)))

  private def assemble(target: AssetId, at: Instant, lines: List[(AccountId, ConvertedAmount)]): Valuation = {
    val perAccount = lines.groupBy(_._1).toList.sortBy(_._1.toLong).map { (account, xs) =>
      val items = xs.map(_._2)
      AccountValuation(account, Total.unchecked(sum(items.flatMap(_.value))), unconverted(items), ownPriced(items), valued(items))
    }
    val everything = lines.map(_._2)
    Valuation(
      target,
      at,
      Total.unchecked(sum(everything.flatMap(_.value))),
      unconverted(everything).filterNot(_.amount.isZero),
      ownPriced(everything),
      perAccount
    )
  }
}

object ValuationServiceLive {
  val layer = ZLayer.fromFunction(ValuationServiceLive.apply)
}
