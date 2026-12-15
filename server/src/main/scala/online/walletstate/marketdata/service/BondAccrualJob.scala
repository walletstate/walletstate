package online.walletstate.marketdata.service

import online.walletstate.marketdata.api.PriceJobKey
import online.walletstate.marketdata.domain.{BondAccrual, JobOutcome}
import online.walletstate.marketdata.service.PriceJobImpl.resolve
import online.walletstate.wallets.api.{AssetNotFound, BondTermsNotFound, GlobalBondTerms, PriceData}
import zio.*

/** The price of mapped bonds in their face asset: the face value plus the coupon accrued so far. */
final case class BondAccrualJob(terms: GlobalBondTerms, config: MarketDataConfig) extends PriceJobImpl {
  val key: PriceJobKey = PriceJobKey.BondAccrual

  def load(request: LoadRequest): UIO[JobOutcome] = {
    val (found, invalid) = resolve(key, request.mapping, request.catalogue)
    ZIO
      .foreach(found) { (asset, _) =>
        terms
          .get(asset.id)
          .fold(
            {
              case _: AssetNotFound     => JobOutcome.problem(Some(asset.id), None, "not an active global bond")
              case _: BondTermsNotFound => JobOutcome.problem(Some(asset.id), None, "no bond terms")
            },
            t => JobOutcome(request.dates.flatMap(d => BondAccrual.price(t, d).map(PriceData(asset.id, t.faceAsset, config.startOf(d), _))), Nil)
          )
      }
      .map(_.foldLeft(JobOutcome(Nil, invalid))(_ ++ _))
  }
}
