package online.walletstate.imports

import online.walletstate.imports.domain.*
import zio.test.*

object IngestValuesSpec extends ZIOSpecDefault {

  def spec =
    suite("Ingest value types")(
      test("a source name is trimmed text of 1 to 64 characters") {
        assertTrue(
          SourceName.from("  Mono Black ").map(SourceName.value).contains("Mono Black"),
          SourceName.from("   ").isEmpty,
          SourceName.from("x" * 64).isDefined,
          SourceName.from("x" * 65).isEmpty
        )
      },
      test("a generated secret is 43 URL-safe characters and never repeats") {
        for {
          secrets <- zio.ZIO.foreach(1 to 50)(_ => WebhookSecret.generate)
          texts = secrets.map(WebhookSecret.value)
        } yield assertTrue(texts.forall(_.matches("^[A-Za-z0-9_-]{43}$")), texts.distinct.size == 50)
      },
      test("a secret that is not 43 URL-safe characters is refused") {
        assertTrue(
          WebhookSecret.from("A" * 43).isDefined,
          WebhookSecret.from("A" * 42).isEmpty,
          WebhookSecret.from("A" * 44).isEmpty,
          WebhookSecret.from("A" * 42 + "+").isEmpty,
          WebhookSecret.from("A" * 42 + "=").isEmpty
        )
      }
    )
}
