package online.walletstate.imports.http

import online.walletstate.imports.domain.{LookupId, TargetId}
import online.walletstate.wallets.api.{AccountId, AssetId}
import zio.schema.annotation.{caseName, discriminatorName}
import zio.schema.{DeriveSchema, Schema}

/** What a lookup entry matches, as the client sends it. */
@discriminatorName("kind")
sealed trait MatcherBody

object MatcherBody {
  @caseName("Exact") final case class ExactMatcherBody(text: String)             extends MatcherBody
  @caseName("Keyword") final case class KeywordMatcherBody(text: String)         extends MatcherBody
  @caseName("Range") final case class RangeMatcherBody(from: String, to: String) extends MatcherBody

  given Schema[MatcherBody] = DeriveSchema.gen[MatcherBody]
}

final case class LookupEntryBody(`match`: MatcherBody, target: TargetId)

object LookupEntryBody {
  given Schema[LookupEntryBody] = DeriveSchema.gen[LookupEntryBody]
}

/** The body of `POST /api/imports/lookups`. */
final case class LookupBody(name: String, target: String, entries: List[LookupEntryBody], default: Option[TargetId])

object LookupBody {
  given Schema[LookupBody] = DeriveSchema.gen[LookupBody]
}

/** The body of `PUT /api/imports/lookups/{lookupId}`: the target is fixed at creation. */
final case class LookupUpdateBody(name: String, entries: List[LookupEntryBody], default: Option[TargetId])

object LookupUpdateBody {
  given Schema[LookupUpdateBody] = DeriveSchema.gen[LookupUpdateBody]
}

final case class TransformBody(decimalComma: Boolean, scale: Int, negate: Boolean, format: Option[String])

object TransformBody {
  given Schema[TransformBody] = DeriveSchema.gen[TransformBody]
}

final case class FieldBody(name: String, source: String, `type`: String, transform: TransformBody)

object FieldBody {
  given Schema[FieldBody] = DeriveSchema.gen[FieldBody]
}

final case class ExtractBody(
    itemsPath: Option[String],
    delimiter: Option[String],
    header: Option[Boolean],
    skipRows: Option[Int],
    fields: List[FieldBody]
)

object ExtractBody {
  given Schema[ExtractBody] = DeriveSchema.gen[ExtractBody]
}

final case class AccountBindingBody(lookup: Option[LookupId], field: Option[String], fixed: Option[AccountId])

object AccountBindingBody {
  given Schema[AccountBindingBody] = DeriveSchema.gen[AccountBindingBody]
}

final case class AssetBindingBody(lookup: Option[LookupId], field: Option[String], fixed: Option[AssetId])

object AssetBindingBody {
  given Schema[AssetBindingBody] = DeriveSchema.gen[AssetBindingBody]
}

final case class CounterpartBindingBody(lookup: LookupId, fields: List[String])

object CounterpartBindingBody {
  given Schema[CounterpartBindingBody] = DeriveSchema.gen[CounterpartBindingBody]
}

final case class FeeBindingBody(field: String, category: AccountId)

object FeeBindingBody {
  given Schema[FeeBindingBody] = DeriveSchema.gen[FeeBindingBody]
}

final case class TagBindingBody(key: String, field: String)

object TagBindingBody {
  given Schema[TagBindingBody] = DeriveSchema.gen[TagBindingBody]
}

final case class BindingsBody(
    account: AccountBindingBody,
    amount: String,
    asset: Option[AssetBindingBody],
    datetime: String,
    description: Option[String],
    counterpart: Option[CounterpartBindingBody],
    fees: List[FeeBindingBody],
    tags: List[TagBindingBody]
)

object BindingsBody {
  given Schema[BindingsBody] = DeriveSchema.gen[BindingsBody]
}

/** The body of `POST /api/imports/mappers` and `PUT /api/imports/mappers/{mapperId}`. */
final case class MapperBody(name: String, format: String, extract: ExtractBody, bindings: BindingsBody)

object MapperBody {
  given Schema[MapperBody] = DeriveSchema.gen[MapperBody]
}

/** The body of `POST /api/imports/mappers/preview`: the mapper as being edited and a sample payload as text. */
final case class PreviewBody(mapper: MapperBody, sample: String)

object PreviewBody {
  given Schema[PreviewBody] = DeriveSchema.gen[PreviewBody]
}

/** A valid preview request. */
final case class PreviewRequest(mapper: online.walletstate.imports.domain.MapperData, sample: String)
