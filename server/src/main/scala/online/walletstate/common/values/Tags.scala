package online.walletstate.common.values

import io.getquill.{JsonbValue, MappedEncoding}
import online.walletstate.common.validation.{Constraint, Validator}
import zio.schema.{DeriveSchema, Schema}

opaque type TagKey = String

object TagKey extends ValueCompanion[String, TagKey](Constraint.text(maxLength = 50))

opaque type TagValue = String

object TagValue extends ValueCompanion[String, TagValue](Constraint.text(maxLength = 50))

/** One tag as the API returns it. */
final case class Tag(key: TagKey, value: TagValue)

object Tag {
  given Schema[Tag] = DeriveSchema.gen[Tag]
}

/** One tag in a request body; the list keeps the order the client sent, so violations point at the right row. */
final case class TagInput(key: String, value: String)

object TagInput {
  given Schema[TagInput] = DeriveSchema.gen[TagInput]
}

/** A tag filter of a list: the key, and optionally one value of it. */
final case class TagFilter(key: TagKey, value: Option[TagValue])

/** The tags of an entity: unique keys, at most `Tags.Max`; stored as a `jsonb` object. */
opaque type Tags = Map[TagKey, TagValue]

object Tags {
  val Max: Int = 20

  val empty: Tags = Map.empty

  def of(tags: Iterable[Tag]): Tags = tags.map(t => t.key -> t.value).toMap

  extension (tags: Tags) {

    /** Ordered by key, so the response does not depend on how the database returns the object. */
    def toList: List[Tag] = tags.toList.map((k, v) => Tag(k, v)).sortBy(t => TagKey.value(t.key))
  }

  /** Validates a body's tag list: size, each key and value (`tags[1].value`) and unique keys. */
  def validator[In](get: In => List[TagInput]): Validator[In, Tags] = {
    val entry = Validator(
      Validator.field("key", (t: TagInput) => t.key, TagKey.constraint),
      Validator.field("value", (t: TagInput) => t.value, TagValue.constraint)
    )(Tag.apply)
    Validator(
      Validator.field("tags", get, Constraint.size[TagInput](maxLength = Max)),
      Validator.each("tags", get, entry),
      Validator.unique("tags", get, (t: TagInput) => t.key.trim, ".key")
    )((_, tags, _) => of(tags))
  }

  given MappedEncoding[Tags, JsonbValue[Map[String, String]]] =
    MappedEncoding(tags => JsonbValue(tags.map((k, v) => TagKey.value(k) -> TagValue.value(v))))

  given MappedEncoding[JsonbValue[Map[String, String]], Tags] =
    MappedEncoding { j =>
      def stored[A](raw: String, value: Option[A]): A = value.getOrElse(throw new IllegalStateException(s"Invalid stored tag $raw"))
      j.value.map((k, v) => stored(k, TagKey.from(k)) -> stored(v, TagValue.from(v)))
    }
}
