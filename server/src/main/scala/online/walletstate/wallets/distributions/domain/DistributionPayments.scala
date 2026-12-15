package online.walletstate.wallets.distributions.domain

import online.walletstate.wallets.api.{AssetType, Distributions}
import online.walletstate.wallets.entries.domain.Total
import online.walletstate.wallets.holdings.domain.*

/** The payments a fund or a stock makes; pure. */
object DistributionPayments {

  /** The taxable announced payments, and the forecast that repeats the last one. */
  def of(assetType: AssetType, distributions: Distributions): SecurityPayments = {
    val kind      = if (assetType == AssetType.Stock) PaymentType.Dividend else PaymentType.Distribution
    val announced = distributions.payments.map(p =>
      PaymentPerUnit(p.payDate, kind, p.asset, Total.unchecked(p.amount.value), taxable = true, recordDate = p.recordDate)
    )
    val last = announced.lastOption
    SecurityPayments(
      None,
      announced,
      last.map(l => DistributionsSummary(distributions.frequency, l.date, l.perUnit, l.asset)),
      today =>
        last.toList.flatMap(l =>
          Forecast.after(l.date, distributions.frequency, today).map(date => l.copy(date = date, recordDate = None, forecast = true))
        )
    )
  }
}
