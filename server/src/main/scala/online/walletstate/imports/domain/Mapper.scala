package online.walletstate.imports.domain

import online.walletstate.common.ids.WalletId
import online.walletstate.common.values.TagKey
import online.walletstate.wallets.api.{AccountId, AssetId}
import zio.schema.{DeriveSchema, Schema}

/** The number options apply to `Number` fields, `format` to `DateTime` fields; the others are left at their defaults. */
final case class Transform(decimalComma: Boolean, scale: Int, negate: Boolean, format: Option[DateFormat])

object Transform {
  val Plain: Transform = Transform(decimalComma = false, 0, negate = false, None)

  val MaxScale: Int = 18

  given Schema[Transform] = DeriveSchema.gen[Transform]
}

final case class Field(name: FieldName, source: FieldSource, `type`: FieldType, transform: Transform)

object Field {
  given Schema[Field] = DeriveSchema.gen[Field]
}

/** `itemsPath` belongs to a `Json` mapper; `delimiter`, `header` and `skipRows` to a `Csv` one. */
final case class ExtractConfig(
    itemsPath: Option[ItemsPath],
    delimiter: Option[Delimiter],
    header: Option[Boolean],
    skipRows: Option[Int],
    fields: List[Field]
)

object ExtractConfig {
  val MaxFields: Int   = 30
  val MaxSkipRows: Int = 20

  given Schema[ExtractConfig] = DeriveSchema.gen[ExtractConfig]
}

/** Either a lookup over a field of the row or a fixed account. */
final case class AccountBinding(lookup: Option[LookupId], field: Option[FieldName], fixed: Option[AccountId])

object AccountBinding {
  given Schema[AccountBinding] = DeriveSchema.gen[AccountBinding]
}

/** Either a lookup over a field of the row or a fixed asset. */
final case class AssetBinding(lookup: Option[LookupId], field: Option[FieldName], fixed: Option[AssetId])

object AssetBinding {
  given Schema[AssetBinding] = DeriveSchema.gen[AssetBinding]
}

/** An account lookup tried over the fields in order. */
final case class CounterpartBinding(lookup: LookupId, fields: List[FieldName])

object CounterpartBinding {
  val MaxFields: Int = 5

  given Schema[CounterpartBinding] = DeriveSchema.gen[CounterpartBinding]
}

final case class FeeBinding(field: FieldName, category: AccountId)

object FeeBinding {
  val MaxFees: Int = 3

  given Schema[FeeBinding] = DeriveSchema.gen[FeeBinding]
}

final case class TagBinding(key: TagKey, field: FieldName)

object TagBinding {
  val MaxTags: Int = 10

  given Schema[TagBinding] = DeriveSchema.gen[TagBinding]
}

final case class Bindings(
    account: AccountBinding,
    amount: FieldName,
    asset: Option[AssetBinding],
    datetime: FieldName,
    description: Option[FieldName],
    counterpart: Option[CounterpartBinding],
    fees: List[FeeBinding],
    tags: List[TagBinding]
) {

  /** The lookups the bindings use. */
  def lookups: Set[LookupId] = (account.lookup.toList ++ asset.flatMap(_.lookup).toList ++ counterpart.map(_.lookup).toList).toSet

  /** The fixed accounts and the fee categories. */
  def accounts: Set[AccountId] = (account.fixed.toList ++ fees.map(_.category)).toSet

  def fixedAsset: Option[AssetId] = asset.flatMap(_.fixed)
}

object Bindings {
  given Schema[Bindings] = DeriveSchema.gen[Bindings]
}

/** A mapper body that passed validation. */
final case class MapperData(name: MapperName, format: MapperFormat, extract: ExtractConfig, bindings: Bindings)

/** `walletId` is internal and never leaves the server. */
final case class Mapper(
    id: MapperId,
    walletId: WalletId,
    name: MapperName,
    format: MapperFormat,
    extract: ExtractConfig,
    bindings: Bindings
) {
  def data: MapperData = MapperData(name, format, extract, bindings)
}

object Mapper {
  val MaxMappers: Int = 50
}

final case class MapperView(id: MapperId, name: MapperName, format: MapperFormat, extract: ExtractConfig, bindings: Bindings)

object MapperView {
  def of(m: Mapper): MapperView = MapperView(m.id, m.name, m.format, m.extract, m.bindings)

  given Schema[MapperView] = DeriveSchema.gen[MapperView]
}

/** A mapper and the lookups it refers to: one row of the `import_mapper_lookups` table. */
final case class MapperLookup(walletId: WalletId, mapperId: MapperId, lookupId: LookupId)
