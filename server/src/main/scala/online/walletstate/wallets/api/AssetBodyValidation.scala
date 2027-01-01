package online.walletstate.wallets.api

import online.walletstate.icons.api.IconId
import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.common.validation.{Constraint, Validator}

object AssetBodyValidation {

  private def identifiers[In](get: In => List[AssetIdentifier]): Validator[In, Map[IdentifierKey, IdentifierValue]] = {
    val entry = Validator(
      Validator.field("key", (e: AssetIdentifier) => e.key, IdentifierKey.constraint),
      Validator.field("value", (e: AssetIdentifier) => e.value, IdentifierValue.constraint)
    )(_ -> _)
    Validator(
      Validator.field("identifiers", get, Constraint.size[AssetIdentifier](maxLength = 10)),
      Validator.each("identifiers", get, entry),
      Validator.unique("identifiers", get, (e: AssetIdentifier) => e.key, ".key")
    )((_, entries, _) => entries.toMap)
  }

  private def asset[In](get: In => AssetData): Validator[In, NewAsset] =
    Validator(
      Validator.field("type", (in: In) => get(in).`type`, AssetType.constraint),
      Validator.field("ticker", (in: In) => get(in).ticker, Ticker.constraint),
      Validator.field("name", (in: In) => get(in).name, AssetName.constraint),
      Validator.field("symbol", (in: In) => get(in).symbol, Constraint.optional(AssetSymbol.constraint)),
      Validator.field("scale", (in: In) => get(in).scale, Constraint.optional(Scale.constraint)),
      identifiers[In](in => get(in).identifiers),
      Validator.field("icon", (in: In) => get(in).icon, Constraint.optional(IconId.constraint))
    )(NewAsset.apply)

  val create: Validator[AssetData, NewAsset] = asset[AssetData](identity)

  val update: Validator[AssetUpdate, AssetEdit] =
    Validator(asset[AssetUpdate](_.data), Validator.pass[AssetUpdate, Boolean](_.isActive))(AssetEdit.apply)

  private[wallets] val limit = Constraint.optional(Constraint.range(1, AssetFilter.MaxLimit))
  private val cursor         = Constraint.optional(Cursor.constraint[AssetKey])

  // A blank search is no search.
  private[wallets] def search(q: Option[String]): Option[String] = q.map(_.trim).filter(_.nonEmpty)

  private[wallets] def paging[In](getLimit: In => Option[Int], getCursor: In => Option[String]): Validator[In, PageRequest[AssetKey]] =
    Validator(
      Validator.field("limit", getLimit, limit),
      Validator.field("cursor", getCursor, cursor)
    )((l, c) => PageRequest(l.getOrElse(AssetFilter.DefaultLimit), c))

  val listGlobal: Validator[GlobalAssetQuery, AssetFilter] =
    Validator(
      Validator.field("q", (in: GlobalAssetQuery) => search(in.q), Constraint.optional(Constraint.text(maxLength = 128))),
      Validator.eachValue("type", (in: GlobalAssetQuery) => in.`type`, AssetType.constraint),
      paging[GlobalAssetQuery](_.limit, _.cursor)
    ) { case (q, types, page) => AssetFilter(q, types, Some(AssetScope.Global), includeRetired = true, page) }
      .withRetired(_.includeRetired, default = true)

  extension [In](v: Validator[In, AssetFilter]) {
    def withRetired(get: In => Option[Boolean], default: Boolean): Validator[In, AssetFilter] =
      Validator(v.fields, in => v.run(in).map(f => f.copy(includeRetired = get(in).getOrElse(default))))
  }
}
