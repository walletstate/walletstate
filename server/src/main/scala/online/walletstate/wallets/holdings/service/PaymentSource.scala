package online.walletstate.wallets.holdings.service

import online.walletstate.wallets.api.{AssetId, AssetType}
import online.walletstate.wallets.holdings.domain.*
import zio.*

/** What a type of security pays: the payments per unit of its assets and how an untaxed one is posted. */
trait PaymentSource {
  def assetType: AssetType

  /** The payments of each of `assets` that have them. Opens no transaction: it must run inside the caller's wallet transaction. */
  def paymentsInTransaction(assets: List[AssetId]): UIO[Map[AssetId, SecurityPayments]]

  /** The entry of an untaxed payment; empty for a type this source does not post that way. */
  def untaxed(payment: UntaxedPayment): Option[UntaxedEntry]
}

/** The sources of every security type that has payments. */
final case class PaymentSources(all: List[PaymentSource]) {
  def of(tpe: AssetType): Option[PaymentSource] = all.find(_.assetType == tpe)
}
