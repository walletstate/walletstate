package online.walletstate.wallets.bonds.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.bonds.db.*
import zio.*

import java.time.Instant

type BondSetErrors = AssetNotFound | BondAssetInvalid | BondFaceAssetInvalid | BondTermsAmountsInvalid

/** The terms of the bonds a wallet sees: global ones to read, its custom ones to manage. */
trait BondTermsService {
  def get(asset: AssetId): WalletIO[AssetNotFound | BondTermsNotFound, BondTerms]
  def set(asset: AssetId, data: BondTermsData): WalletIO[BondSetErrors, BondTerms]
  def remove(asset: AssetId): WalletIO[AssetNotFound | BondTermsNotFound, Unit]
}

/** The terms logic both routes share; it runs inside the caller's transaction. */
trait BondTermsCore extends BondsQueries {
  def assets: AssetsService

  private val DefaultScale = 2
  private val RateScale    = 8

  /** The asset when this transaction sees it and `scopes` include its scope. */
  private def visible(asset: AssetId, scopes: Set[AssetScope]): IO[AssetNotFound, Asset] =
    assets.assetsInTransaction(List(asset)).map(_.headOption.filter(a => scopes.contains(a.scope))).someOrFail(AssetNotFound(asset))

  protected def getIn(asset: AssetId, scopes: Set[AssetScope]): IO[AssetNotFound | BondTermsNotFound, BondTerms] =
    for {
      _    <- visible(asset, scopes)
      row  <- termsRowOf(asset).orDie.someOrFail(BondTermsNotFound(asset))
      rows <- couponsOf(asset).orDie
    } yield row.toTerms(rows)

  protected def removeIn(asset: AssetId, scope: AssetScope): IO[AssetNotFound | BondTermsNotFound, Unit] =
    for {
      _ <- visible(asset, Set(scope))
      _ <- lockBond(asset).orDie
      _ <- termsRowOf(asset).orDie.someOrFail(BondTermsNotFound(asset))
      _ <- deleteTerms(asset).orDie
    } yield ()

  protected def setIn(asset: AssetId, scope: AssetScope, data: BondTermsData, now: Instant): IO[BondSetErrors, BondTerms] =
    for {
      bond     <- visible(asset, Set(scope))
      _        <- lockBond(asset).orDie
      _        <- ZIO.fail(BondAssetInvalid(asset)).unless(bond.`type` == AssetType.Bond)
      existing <- termsRowOf(asset).orDie
      face     <- faceAsset(bond, data.faceAsset, existing.map(_.faceAssetId))
      _        <- checkScale(face.scale.fold(DefaultScale)(_.value), data)
      (row, coupons) = BondRows.of(bond.walletId, asset, face, data, now)
      _ <- deleteTerms(asset).orDie
      _ <- insertTerms(row, coupons).orDie
    } yield row.toTerms(coupons)

  // The face asset is active (the one the terms already use may be retired since) and not a bond; a global bond is paid in a global asset.
  private def faceAsset(bond: Asset, face: AssetId, kept: Option[AssetId]): IO[BondFaceAssetInvalid, Asset] =
    assets
      .assetsInTransaction(List(face))
      .map(
        _.headOption.filter(a =>
          (a.isActive || kept.contains(a.id)) && a.`type` != AssetType.Bond &&
            (a.scope == AssetScope.Global || (bond.scope == AssetScope.Wallet && a.walletId == bond.walletId))
        )
      )
      .someOrFail(BondFaceAssetInvalid(face))

  private def checkScale(scale: Int, data: BondTermsData): IO[BondTermsAmountsInvalid, Unit] = {
    def fine(value: BondAmount, max: Int): Boolean = value.value.bigDecimal.stripTrailingZeros.scale <= max
    val invalid: Option[String]                    =
      if (!fine(data.faceValue, scale)) Some("faceValue")
      else data.coupons.indexWhere(c => !fine(c.amount, math.max(RateScale, scale))) match {
        case -1 => None
        case i  => Some(s"coupons[$i].amount")
      }
    ZIO.foreachDiscard(invalid)(f => ZIO.fail(BondTermsAmountsInvalid(f)))
  }
}

final case class BondTermsServiceLive(quill: WalletStateQuill, assets: AssetsService) extends BondTermsService, BondTermsCore {
  private val Readable = Set(AssetScope.Global, AssetScope.Wallet)

  def get(asset: AssetId): WalletIO[AssetNotFound | BondTermsNotFound, BondTerms] =
    quill.inWallet(getIn(asset, Readable))

  def set(asset: AssetId, data: BondTermsData): WalletIO[BondSetErrors, BondTerms] =
    WalletStateClock.now.flatMap(now => quill.inWallet[WalletContext, BondSetErrors, BondTerms](setIn(asset, AssetScope.Wallet, data, now)))

  def remove(asset: AssetId): WalletIO[AssetNotFound | BondTermsNotFound, Unit] =
    quill.inWallet(removeIn(asset, AssetScope.Wallet))
}

object BondTermsServiceLive {
  val layer = ZLayer.fromFunction(BondTermsServiceLive.apply)
}

/** The terms of global bonds, written without a wallet. */
final case class GlobalBondTermsLive(quill: WalletStateQuill, assets: AssetsService) extends GlobalBondTerms, BondTermsCore {

  def get(asset: AssetId): IO[AssetNotFound | BondTermsNotFound, BondTerms] =
    quill.global(getIn(asset, Set(AssetScope.Global)))

  def set(asset: AssetId, data: BondTermsData): IO[BondSetErrors, BondTerms] =
    WalletStateClock.now.flatMap(now => quill.global[Any, BondSetErrors, BondTerms](setIn(asset, AssetScope.Global, data, now)))

  def remove(asset: AssetId): IO[AssetNotFound | BondTermsNotFound, Unit] =
    quill.global(removeIn(asset, AssetScope.Global))
}
