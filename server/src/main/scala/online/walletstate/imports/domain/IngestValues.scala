package online.walletstate.imports.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.IdCompanion
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import zio.*
import zio.schema.{DeriveSchema, Schema}

import java.security.SecureRandom
import java.util.Base64

opaque type SourceId = Long
object SourceId extends IdCompanion[SourceId]

opaque type DeliveryId = Long
object DeliveryId extends IdCompanion[DeliveryId]

opaque type ItemId = Long
object ItemId extends IdCompanion[ItemId]

opaque type SourceName = String

object SourceName extends ValueCompanion[String, SourceName](Constraint.text(maxLength = 64)) {
  given Example[SourceName] = Example.of("Mono Black")
}

/** The secret in the URL a webhook source receives at: 32 random bytes as 43 URL-safe base64 characters. */
opaque type WebhookSecret = String

object WebhookSecret
    extends ValueCompanion[String, WebhookSecret](
      Constraint.text(minLength = 43, maxLength = 43, pattern = Some("webhookSecret" -> "^[A-Za-z0-9_-]{43}$".r))
    ) {
  given Example[WebhookSecret] = Example.of(from("A" * 43).get)

  private val random = new SecureRandom()

  /** A secret from a secure random generator, not ZIO's `Random`: the secret is what authorizes a public route. */
  val generate: UIO[WebhookSecret] = ZIO.succeed {
    val bytes = new Array[Byte](32)
    random.nextBytes(bytes)
    from(Base64.getUrlEncoder.withoutPadding.encodeToString(bytes)).get
  }
}

enum SourceKind {
  case Webhook
}

object SourceKind extends EnumCompanion[SourceKind] {
  given Schema[SourceKind]  = DeriveSchema.gen[SourceKind]
  given Example[SourceKind] = Example.of(SourceKind.Webhook)
}

enum CommitMode {
  case Auto, Review
}

object CommitMode extends EnumCompanion[CommitMode] {
  given Schema[CommitMode] = DeriveSchema.gen[CommitMode]
}

enum ItemStatus {
  case Pending, Committing, Committed, Discarded, Duplicate, Skipped, Failed
}

object ItemStatus extends EnumCompanion[ItemStatus] {
  given Schema[ItemStatus] = DeriveSchema.gen[ItemStatus]
}
