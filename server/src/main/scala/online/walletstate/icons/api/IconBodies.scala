package online.walletstate.icons.api

import zio.schema.{DeriveSchema, Schema}

/** The body of an upload; `content` is base64. The id is computed by the server. */
final case class IconUploadBody(contentType: String, content: String, purposes: List[String], keywords: List[String])

object IconUploadBody {
  given Schema[IconUploadBody] = DeriveSchema.gen[IconUploadBody]
}

final case class IconEditBody(purposes: List[String], keywords: List[String])

object IconEditBody {
  given Schema[IconEditBody] = DeriveSchema.gen[IconEditBody]
}
