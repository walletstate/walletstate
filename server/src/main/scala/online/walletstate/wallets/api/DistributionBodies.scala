package online.walletstate.wallets.api

import zio.schema.{DeriveSchema, Schema}

final case class DistributionPaymentBody(recordDate: Option[String], payDate: String, amount: String, asset: AssetId)

object DistributionPaymentBody {
  given Schema[DistributionPaymentBody] = DeriveSchema.gen[DistributionPaymentBody]
}

/** The body of `PUT /api/assets/{assetId}/distributions` and `PUT /api/admin/assets/{assetId}/distributions`. */
final case class DistributionsBody(frequency: String, payments: List[DistributionPaymentBody])

object DistributionsBody {
  given Schema[DistributionsBody] = DeriveSchema.gen[DistributionsBody]
}
