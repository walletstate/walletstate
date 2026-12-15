package online.walletstate.wallets.tags.domain

import online.walletstate.common.values.{EnumCompanion, TagKey, TagValue}
import zio.schema.{DeriveSchema, Schema}

/** The tagged entities a tag listing can scan. */
enum TagKind {
  case Account, Subject, Entry, Posting
}

object TagKind extends EnumCompanion[TagKind] {
  given Schema[TagKind] = DeriveSchema.gen[TagKind]
}

/** A value of a tag key and the number of tagged entities carrying the pair. */
final case class TagValueCount(value: TagValue, count: Long)

object TagValueCount {
  given Schema[TagValueCount] = DeriveSchema.gen[TagValueCount]
}

/** A tag key with its distinct values, sorted by code point. */
final case class TagSummary(key: TagKey, values: List[TagValueCount])

object TagSummary {
  given Schema[TagSummary] = DeriveSchema.gen[TagSummary]
}
