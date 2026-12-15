package online.walletstate.wallets.api

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.{IdCompanion, WalletId}
import online.walletstate.common.paging.{CursorKey, PageRequest}
import online.walletstate.icons.api.IconId
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import zio.schema.{DeriveSchema, Schema}

opaque type AssetId = Long
object AssetId extends IdCompanion[AssetId]

opaque type Ticker = String

object Ticker extends ValueCompanion[String, Ticker](Constraint.text(maxLength = 20, pattern = Some("ticker" -> "^\\S+$".r))) {
  given Example[Ticker] = Example.of("USD")
}

opaque type AssetName = String

object AssetName extends ValueCompanion[String, AssetName](Constraint.text(maxLength = 64)) {
  given Example[AssetName] = Example.of("US dollar")
}

opaque type AssetSymbol = String

object AssetSymbol extends ValueCompanion[String, AssetSymbol](Constraint.text(maxLength = 8))

opaque type Scale = Int

object Scale extends ValueCompanion[Int, Scale](Constraint.range(0, 18))

opaque type IdentifierKey = String

object IdentifierKey extends ValueCompanion[String, IdentifierKey](Constraint.text(
      maxLength = 32,
      pattern = Some("identifierKey" -> "^[a-z0-9_.-]+$".r),
      normalize = identity
    )) {
  given Example[IdentifierKey] = Example.of("iso4217")
}

opaque type IdentifierValue = String

object IdentifierValue extends ValueCompanion[String, IdentifierValue](Constraint.text(maxLength = 128)) {
  given Example[IdentifierValue] = Example.of("UAH")
}

enum AssetType {
  case Fiat, Crypto, Bond, Stock, Fund, Commodity, RealEstate, Other
}

object AssetType extends EnumCompanion[AssetType] {
  given Schema[AssetType] = DeriveSchema.gen[AssetType]
}

enum AssetScope {
  case Global, Wallet
}

object AssetScope extends EnumCompanion[AssetScope] {
  given Schema[AssetScope] = DeriveSchema.gen[AssetScope]
}

/** `walletId` is internal: it is set for custom assets only and never leaves the server. */
final case class Asset(
    id: AssetId,
    scope: AssetScope,
    walletId: Option[WalletId],
    `type`: AssetType,
    ticker: Ticker,
    name: AssetName,
    symbol: Option[AssetSymbol],
    scale: Option[Scale],
    identifiers: Map[IdentifierKey, IdentifierValue],
    iconId: Option[IconId],
    isActive: Boolean
) {
  def edited(e: AssetEdit): Asset =
    copy(
      `type` = e.data.`type`,
      ticker = e.data.ticker,
      name = e.data.name,
      symbol = e.data.symbol,
      scale = e.data.scale,
      identifiers = e.data.identifiers,
      iconId = e.data.icon,
      isActive = e.isActive
    )
}

object Asset {
  def make(id: AssetId, scope: AssetScope, walletId: Option[WalletId], data: NewAsset): Asset =
    Asset(id, scope, walletId, data.`type`, data.ticker, data.name, data.symbol, data.scale, data.identifiers, data.icon, isActive = true)
}

/** An asset body that passed validation. */
final case class NewAsset(
    `type`: AssetType,
    ticker: Ticker,
    name: AssetName,
    symbol: Option[AssetSymbol],
    scale: Option[Scale],
    identifiers: Map[IdentifierKey, IdentifierValue],
    icon: Option[IconId]
)

final case class AssetEdit(data: NewAsset, isActive: Boolean)

/** A position in the catalogue order: `lower(ticker)` as the database computes it, then the id. */
final case class AssetKey(sortKey: String, id: AssetId)

object AssetKey {
  given CursorKey[AssetKey] = new CursorKey[AssetKey] {
    def encode(key: AssetKey): String = s"${key.id.toLong}:${key.sortKey}"

    def decode(raw: String): Option[AssetKey] =
      raw.indexOf(':') match {
        case -1 => None
        case i  => AssetId.parse(raw.substring(0, i)).toOption.map(AssetKey(raw.substring(i + 1), _))
      }
  }
}

/** A valid list request; `limit` is the page size. */
final case class AssetFilter(
    q: Option[String],
    types: List[AssetType],
    scope: Option[AssetScope],
    includeRetired: Boolean,
    page: PageRequest[AssetKey]
)

object AssetFilter {
  val DefaultLimit: Int = 50
  val MaxLimit: Int     = 200
}
