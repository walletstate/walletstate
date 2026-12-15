package online.walletstate.wallets.distributions.db

import online.walletstate.common.ids.WalletId
import online.walletstate.wallets.api.*

import java.time.{Instant, LocalDate}

/** The `distributions` row; `walletId` repeats the asset's and is empty for a global asset. */
final case class DistributionsRow(
    assetId: AssetId,
    assetType: AssetType,
    walletId: Option[WalletId],
    frequency: Frequency,
    updatedAt: Instant
) {
  def toDistributions(payments: List[DistributionPaymentRow]): Distributions =
    Distributions(
      assetId,
      frequency,
      payments.sortBy(_.payDate).map(p => DistributionPayment(p.recordDate, p.payDate, p.amount, p.paymentAssetId))
    )
}

/** The `distribution_payments` row. */
final case class DistributionPaymentRow(
    assetId: AssetId,
    walletId: Option[WalletId],
    payDate: LocalDate,
    recordDate: Option[LocalDate],
    amount: DistributionAmount,
    paymentAssetId: AssetId,
    paymentAssetScope: AssetScope
)

object DistributionRows {
  def of(
      held: Asset,
      data: DistributionsData,
      paid: Map[AssetId, Asset],
      now: Instant
  ): (DistributionsRow, List[DistributionPaymentRow]) =
    (
      DistributionsRow(held.id, held.`type`, held.walletId, data.frequency, now),
      data.payments.map(p => DistributionPaymentRow(held.id, held.walletId, p.payDate, p.recordDate, p.amount, p.asset, paid(p.asset).scope))
    )
}
