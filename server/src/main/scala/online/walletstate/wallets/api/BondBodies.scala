package online.walletstate.wallets.api

import zio.schema.{DeriveSchema, Schema}

final case class CouponBody(date: String, amount: String)

object CouponBody {
  given Schema[CouponBody] = DeriveSchema.gen[CouponBody]
}

/** The body of `PUT /api/assets/{assetId}/bond` and `PUT /api/admin/assets/{assetId}/bond`. */
final case class BondTermsBody(faceValue: String, faceAsset: AssetId, issuedOn: String, maturesOn: String, coupons: List[CouponBody])

object BondTermsBody {
  given Schema[BondTermsBody] = DeriveSchema.gen[BondTermsBody]
}
