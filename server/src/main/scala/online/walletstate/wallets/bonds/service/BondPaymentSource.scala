package online.walletstate.wallets.bonds.service

import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.api.{AssetId, AssetType}
import online.walletstate.wallets.bonds.db.BondsQueries
import online.walletstate.wallets.bonds.domain.BondPayments
import online.walletstate.wallets.holdings.domain.{SecurityPayments, UntaxedEntry, UntaxedPayment}
import online.walletstate.wallets.holdings.service.PaymentSource
import zio.*

/** The payments of bonds: coupons and the redemption of their terms. */
final case class BondPaymentSource(quill: WalletStateQuill) extends PaymentSource, BondsQueries {
  val assetType: AssetType = AssetType.Bond

  def paymentsInTransaction(assets: List[AssetId]): UIO[Map[AssetId, SecurityPayments]] = (termsRowsOf(assets) <*> couponsOfAll(assets)).orDie.map(
    (terms, coupons) =>
      terms.map(t => t.assetId -> BondPayments.of(t.toTerms(coupons.filter(_.assetId == t.assetId)))).toMap
  )

  def untaxed(payment: UntaxedPayment): Option[UntaxedEntry] = BondPayments.untaxed(payment)
}

object BondPaymentSource {
  val layer = ZLayer.fromFunction(BondPaymentSource.apply)
}
