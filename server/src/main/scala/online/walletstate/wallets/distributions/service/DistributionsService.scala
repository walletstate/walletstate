package online.walletstate.wallets.distributions.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.distributions.db.*
import zio.*

import java.time.Instant

type DistributionsSetErrors = AssetNotFound | DistributionsAssetInvalid | DistributionPaymentAssetInvalid | DistributionsAmountsInvalid

/** The distributions of the funds and stocks a wallet sees: global ones to read, its custom ones to manage. */
trait DistributionsService {
  def get(asset: AssetId): WalletIO[AssetNotFound | DistributionsNotFound, Distributions]
  def set(asset: AssetId, data: DistributionsData): WalletIO[DistributionsSetErrors, Distributions]
  def remove(asset: AssetId): WalletIO[AssetNotFound | DistributionsNotFound, Unit]
}

/** The distributions logic both routes share; it runs inside the caller's transaction. */
trait DistributionsCore extends DistributionsQueries {
  def assets: AssetsService

  private val DefaultScale = 2
  private val RateScale    = 8

  private val Paying: Set[AssetType] = Set(AssetType.Fund, AssetType.Stock)

  /** The asset when this transaction sees it and `scopes` include its scope. */
  private def visible(asset: AssetId, scopes: Set[AssetScope]): IO[AssetNotFound, Asset] =
    assets.assetsInTransaction(List(asset)).map(_.headOption.filter(a => scopes.contains(a.scope))).someOrFail(AssetNotFound(asset))

  protected def getIn(asset: AssetId, scopes: Set[AssetScope]): IO[AssetNotFound | DistributionsNotFound, Distributions] =
    for {
      _        <- visible(asset, scopes)
      row      <- distributionsRowOf(asset).orDie.someOrFail(DistributionsNotFound(asset))
      payments <- paymentsOfAsset(asset).orDie
    } yield row.toDistributions(payments)

  protected def removeIn(asset: AssetId, scope: AssetScope): IO[AssetNotFound | DistributionsNotFound, Unit] =
    for {
      _ <- visible(asset, Set(scope))
      _ <- lockDistributions(asset).orDie
      _ <- distributionsRowOf(asset).orDie.someOrFail(DistributionsNotFound(asset))
      _ <- deleteDistributions(asset).orDie
    } yield ()

  protected def setIn(asset: AssetId, scope: AssetScope, data: DistributionsData, now: Instant): IO[DistributionsSetErrors, Distributions] =
    for {
      held <- visible(asset, Set(scope))
      _    <- lockDistributions(asset).orDie
      _    <- ZIO.fail(DistributionsAssetInvalid(asset)).unless(Paying.contains(held.`type`))
      kept <- paymentsOfAsset(asset).orDie.map(_.map(_.paymentAssetId).toSet)
      paid <- paymentAssets(held, data, kept)
      _    <- checkScales(data, paid)
      (row, payments) = DistributionRows.of(held, data, paid, now)
      _ <- deleteDistributions(asset).orDie
      _ <- insertDistributions(row, payments).orDie
    } yield row.toDistributions(payments)

  // A payment asset is active (one the distributions already use may be retired since) and not a bond, a fund or a stock; a global fund or stock is paid in a global asset.
  private def paymentAssets(held: Asset, data: DistributionsData, kept: Set[AssetId]): IO[DistributionPaymentAssetInvalid, Map[AssetId, Asset]] =
    for {
      found <- assets.assetsInTransaction(data.payments.map(_.asset).distinct)
      byId = found.map(a => a.id -> a).toMap
      _ <- ZIO.foreachDiscard(data.payments.zipWithIndex) { (p, i) =>
        val ok = byId.get(p.asset).exists(a =>
          (a.isActive || kept.contains(a.id)) && !Paying.contains(a.`type`) && a.`type` != AssetType.Bond &&
            (a.scope == AssetScope.Global || (held.scope == AssetScope.Wallet && a.walletId == held.walletId))
        )
        ZIO.fail(DistributionPaymentAssetInvalid(s"payments[$i].asset")).unless(ok)
      }
    } yield byId

  private def checkScales(data: DistributionsData, paid: Map[AssetId, Asset]): IO[DistributionsAmountsInvalid, Unit] =
    ZIO.foreachDiscard(data.payments.zipWithIndex) { (p, i) =>
      val scale = math.max(RateScale, paid(p.asset).scale.fold(DefaultScale)(_.value))
      ZIO.fail(DistributionsAmountsInvalid(s"payments[$i].amount")).when(p.amount.value.bigDecimal.stripTrailingZeros.scale > scale)
    }
}

final case class DistributionsServiceLive(quill: WalletStateQuill, assets: AssetsService) extends DistributionsService, DistributionsCore {
  private val Readable = Set(AssetScope.Global, AssetScope.Wallet)

  def get(asset: AssetId): WalletIO[AssetNotFound | DistributionsNotFound, Distributions] =
    quill.inWallet(getIn(asset, Readable))

  def set(asset: AssetId, data: DistributionsData): WalletIO[DistributionsSetErrors, Distributions] =
    WalletStateClock.now.flatMap(now =>
      quill.inWallet[WalletContext, DistributionsSetErrors, Distributions](setIn(asset, AssetScope.Wallet, data, now))
    )

  def remove(asset: AssetId): WalletIO[AssetNotFound | DistributionsNotFound, Unit] =
    quill.inWallet(removeIn(asset, AssetScope.Wallet))
}

object DistributionsServiceLive {
  val layer = ZLayer.fromFunction(DistributionsServiceLive.apply)
}

/** The distributions of global funds and stocks, written without a wallet. */
final case class GlobalDistributionsLive(quill: WalletStateQuill, assets: AssetsService) extends GlobalDistributions, DistributionsCore {

  def get(asset: AssetId): IO[AssetNotFound | DistributionsNotFound, Distributions] =
    quill.global(getIn(asset, Set(AssetScope.Global)))

  def set(asset: AssetId, data: DistributionsData): IO[DistributionsSetErrors, Distributions] =
    WalletStateClock.now.flatMap(now => quill.global[Any, DistributionsSetErrors, Distributions](setIn(asset, AssetScope.Global, data, now)))

  def remove(asset: AssetId): IO[AssetNotFound | DistributionsNotFound, Unit] =
    quill.global(removeIn(asset, AssetScope.Global))
}
