package online.walletstate.wallets.tags.http

import zio.schema.{DeriveSchema, Schema}

/** The query of `GET /api/tags`; `entity` is a `TagKind`. */
final case class TagsQuery(entity: Option[String])

object TagsQuery {
  given Schema[TagsQuery] = DeriveSchema.gen[TagsQuery]
}
