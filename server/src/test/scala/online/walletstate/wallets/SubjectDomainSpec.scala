package online.walletstate.wallets

import online.walletstate.common.validation.Rule

import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.folders.domain.FolderKind
import online.walletstate.wallets.subjects.db.ReportPeriod
import online.walletstate.wallets.subjects.domain.*
import zio.Chunk
import zio.schema.codec.JsonCodec
import zio.test.*
object SubjectDomainSpec extends ZIOSpecDefault {

  private val codec = JsonCodec.schemaBasedBinaryCodec[SubjectLink]

  private def json(link: SubjectLink): String = new String(codec.encode(link).toArray, "UTF-8")

  private def parse(raw: String): Either[?, SubjectLink] = codec.decode(Chunk.fromArray(raw.getBytes("UTF-8")))

  def spec = suite("Subject domain")(
    suite("values")(
      test("name is trimmed, 1 to 64 characters") {
        assertTrue(
          SubjectName.from("  Квартира на Подолі ").map(_.value).contains("Квартира на Подолі"),
          SubjectName.from("x" * 64).isDefined,
          SubjectName.from("x" * 65).isEmpty,
          SubjectName.from("   ").isEmpty,
          SubjectName.constraint.validate("").toEither == Left(zio.NonEmptyChunk(Rule.Required)),
          SubjectName.constraint.validate("x" * 65).toEither == Left(zio.NonEmptyChunk(Rule.MaxLength(64)))
        )
      },
      test("subjects have their own folder kind") {
        assertTrue(FolderKind.constraint.validate("Subjects").toOption.contains(FolderKind.Subjects))
      },
      test("report period names the date_trunc unit") {
        assertTrue(
          ReportPeriod.constraint.validate("Month").toOption.map(_.unit).contains("month"),
          ReportPeriod.constraint.validate("Year").toOption.map(_.unit).contains("year"),
          ReportPeriod.constraint.validate("Week").toOption.isEmpty
        )
      }
    ),
    suite("link JSON")(
      test("a link is a tagged union on type") {
        val asset   = SubjectLink.AssetLink(AssetId.fromLong(5L))
        val account = SubjectLink.AccountLink(AccountId.fromLong(7L))
        assertTrue(
          json(asset) == """{"type":"Asset","asset":"5"}""",
          json(account) == """{"type":"Account","account":"7"}""",
          parse(json(asset)) == Right(asset),
          parse(json(account)) == Right(account),
          parse("""{"type":"Other","asset":"5"}""").isLeft,
          parse("""{"asset":"5"}""").isLeft
        )
      }
    )
  )
}
