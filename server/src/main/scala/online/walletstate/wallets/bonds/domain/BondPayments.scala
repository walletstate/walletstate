package online.walletstate.wallets.bonds.domain

import online.walletstate.common.values.Tags

import online.walletstate.wallets.api.{AccountId, Amount, AssetId, BondTerms, EntryKind}
import online.walletstate.wallets.entries.domain.{Posting, Total}
import online.walletstate.wallets.holdings.domain.*

import java.math.BigDecimal as JBigDecimal

/** The payments a bond makes; pure. */
object BondPayments {

  /** A taxable coupon on each coupon date and the untaxed redemption of the face value on maturity, which sorts after a coupon of that day. */
  def of(terms: BondTerms): SecurityPayments = {
    val coupons = terms.coupons.map(c => PaymentPerUnit(c.date, PaymentType.Coupon, terms.faceAsset, Total.unchecked(c.amount.value), taxable = true))
    val redemption =
      PaymentPerUnit(terms.maturesOn, PaymentType.Redemption, terms.faceAsset, Total.unchecked(terms.faceValue.value), taxable = false)
    SecurityPayments(Some(BondSummary(Total.unchecked(terms.faceValue.value), terms.faceAsset, terms.maturesOn)), coupons :+ redemption)
  }

  /**
   * The redemption as an exchange: the units out of every account that holds them, with the subject, through `Conversion` against the gross in the
   * face asset, which goes to the payout account with the subject. Coupons are taxable and never come here.
   */
  def untaxed(p: UntaxedPayment): Option[UntaxedEntry] =
    Option.when(p.`type` == PaymentType.Redemption) {
      def posting(account: AccountId, asset: AssetId, amount: JBigDecimal, who: Boolean): Posting =
        Posting(account, asset, Amount.unchecked(BigDecimal(amount)), Option.when(who)(p.subject), Tags.empty)

      val units = p.held.foldLeft(JBigDecimal.ZERO)((sum, h) => sum.add(h._2))
      UntaxedEntry(
        EntryKind.Exchange,
        p.held.map((account, held) => posting(account, p.heldAsset, held.negate, who = true)) ++ List(
          posting(p.conversion, p.heldAsset, units, who = false),
          posting(p.conversion, p.paymentAsset, p.gross.negate, who = false),
          posting(p.payout, p.paymentAsset, p.gross, who = true)
        )
      )
    }
}
