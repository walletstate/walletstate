package online.walletstate.wallets.distributions.service

import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.api.{AssetId, AssetType}
import online.walletstate.wallets.distributions.db.DistributionsQueries
import online.walletstate.wallets.distributions.domain.DistributionPayments
import online.walletstate.wallets.holdings.domain.{SecurityPayments, UntaxedEntry, UntaxedPayment}
import online.walletstate.wallets.holdings.service.PaymentSource
import zio.*

/** The payments of funds and stocks: their announced distributions or dividends, taxable. One source serves one of the two types. */
final case class DistributionPaymentSource(quill: WalletStateQuill, assetType: AssetType) extends PaymentSource, DistributionsQueries {

  def paymentsInTransaction(assets: List[AssetId]): UIO[Map[AssetId, SecurityPayments]] =
    (distributionsRowsOf(assets) <*> paymentsOfAll(assets)).orDie.map((rows, payments) =>
      rows.map(r => r.assetId -> DistributionPayments.of(assetType, r.toDistributions(payments.filter(_.assetId == r.assetId)))).toMap
    )

  def untaxed(payment: UntaxedPayment): Option[UntaxedEntry] = None
}

object DistributionPaymentSource {
  def all(quill: WalletStateQuill): List[DistributionPaymentSource] =
    List(DistributionPaymentSource(quill, AssetType.Fund), DistributionPaymentSource(quill, AssetType.Stock))
}
