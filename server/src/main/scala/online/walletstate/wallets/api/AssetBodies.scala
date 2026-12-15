package online.walletstate.wallets.api

import online.walletstate.common.paging.Page
import online.walletstate.icons.api.IconId
import zio.schema.{DeriveSchema, Schema}

/** One identifier in a request body; the list keeps the order the user sent, so violations point at the right row. */
final case class AssetIdentifier(key: String, value: String)

object AssetIdentifier {
  given Schema[AssetIdentifier] = DeriveSchema.gen[AssetIdentifier]
}

/** The body of a create request. */
final case class AssetData(
    `type`: String,
    ticker: String,
    name: String,
    symbol: Option[String],
    scale: Option[Int],
    identifiers: List[AssetIdentifier],
    icon: Option[String]
)

object AssetData {
  given Schema[AssetData] = DeriveSchema.gen[AssetData]
}

/** The body of an update request: every field of `AssetData` plus `isActive`. */
final case class AssetUpdate(
    `type`: String,
    ticker: String,
    name: String,
    symbol: Option[String],
    scale: Option[Int],
    identifiers: List[AssetIdentifier],
    icon: Option[String],
    isActive: Boolean
) {
  def data: AssetData = AssetData(`type`, ticker, name, symbol, scale, identifiers, icon)
}

object AssetUpdate {
  given Schema[AssetUpdate] = DeriveSchema.gen[AssetUpdate]
}

/** An asset as the API shows it: a member must not learn which wallet owns a custom asset. */
final case class AssetView(
    id: AssetId,
    scope: AssetScope,
    `type`: AssetType,
    ticker: Ticker,
    name: AssetName,
    symbol: Option[AssetSymbol],
    scale: Option[Scale],
    identifiers: Map[IdentifierKey, IdentifierValue],
    icon: Option[IconId],
    isActive: Boolean
)

object AssetView {
  def of(a: Asset): AssetView =
    AssetView(a.id, a.scope, a.`type`, a.ticker, a.name, a.symbol, a.scale, a.identifiers, a.iconId, a.isActive)

  given Schema[AssetView]       = DeriveSchema.gen[AssetView]
  given Schema[Page[AssetView]] = Page.schema[AssetView]("AssetPage")
}

/** The query of `GET /api/admin/assets`. */
final case class GlobalAssetQuery(
    q: Option[String],
    `type`: List[String],
    includeRetired: Option[Boolean],
    limit: Option[Int],
    cursor: Option[String]
)

object GlobalAssetQuery {
  given Schema[GlobalAssetQuery] = DeriveSchema.gen[GlobalAssetQuery]
}
