package online.walletstate.wallets.assets.http

import zio.schema.{DeriveSchema, Schema}

/** The query of `GET /api/assets`; absent values mean no filter. */
final case class AssetQuery(
    q: Option[String],
    `type`: List[String],
    scope: Option[String],
    includeRetired: Option[Boolean],
    limit: Option[Int],
    cursor: Option[String]
)

object AssetQuery {
  given Schema[AssetQuery] = DeriveSchema.gen[AssetQuery]
}
