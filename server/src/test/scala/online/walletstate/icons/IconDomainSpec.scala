package online.walletstate.icons

import online.walletstate.common.validation.{FieldViolation, Rule}
import online.walletstate.icons.api.*
import zio.*
import zio.test.*

import java.nio.charset.StandardCharsets
import java.util.Base64

object IconDomainSpec extends ZIOSpecDefault {

  def bytes(values: Int*): Array[Byte] = values.map(_.toByte).toArray

  val png: Array[Byte]          = bytes(0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a) ++ Array.fill(20)(1.toByte)
  val jpeg: Array[Byte]         = bytes(0xff, 0xd8, 0xff, 0xe0) ++ Array.fill(20)(2.toByte)
  val webp: Array[Byte]         = "RIFF".getBytes ++ bytes(0, 0, 0, 0) ++ "WEBPVP8 ".getBytes
  val avif: Array[Byte]         = bytes(0, 0, 0, 24) ++ "ftypavif".getBytes ++ bytes(0, 0, 0, 0) ++ "mif1avif".getBytes
  val avifSequence: Array[Byte] = bytes(0, 0, 0, 24) ++ "ftypmif1".getBytes ++ bytes(0, 0, 0, 0) ++ "miafavis".getBytes
  val heic: Array[Byte]         = bytes(0, 0, 0, 24) ++ "ftypheic".getBytes ++ bytes(0, 0, 0, 0) ++ "mif1heix".getBytes
  val svg: Array[Byte]          = """<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>""".getBytes(StandardCharsets.UTF_8)

  def base64(b: Array[Byte]): String = Base64.getEncoder.encodeToString(b)

  def body(
      contentType: String,
      content: Array[Byte],
      purposes: List[String] = Nil,
      keywords: List[String] = Nil
  ): IconUploadBody = IconUploadBody(contentType, base64(content), purposes, keywords)

  def violations(b: IconUploadBody): List[FieldViolation] = IconBodyValidation.upload.run(b).toEither.left.map(_.toList).left.getOrElse(Nil)

  def fields(b: IconUploadBody): List[String] = violations(b).map(_.field)

  private val accepted = List(
    "image/png"     -> png,
    "image/jpeg"    -> jpeg,
    "image/webp"    -> webp,
    "image/avif"    -> avif,
    "image/svg+xml" -> svg
  )

  def spec = suite("Icon bodies")(
    suite("signatures")(
      accepted.map { (tpe, content) =>
        test(s"$tpe bytes are accepted as $tpe and refused as every other type") {
          val others = accepted.map(_._1).filterNot(_ == tpe)
          assertTrue(
            fields(body(tpe, content)).isEmpty,
            others.forall(o => fields(body(o, content)) == List("content"))
          )
        }
      }*
    ) + suite("AVIF and SVG variants")(
      test("an AVIF image sequence is accepted by its compatible brand") {
        assertTrue(fields(body("image/avif", avifSequence)).isEmpty, fields(body("image/avif", heic)) == List("content"))
      },
      test("SVG may follow a declaration, comments and a doctype") {
        val text =
          """<?xml version="1.0" encoding="UTF-8"?>
            |<!-- made by hand -->
            |<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [ <!ENTITY a "b"> ]>
            |<svg:svg xmlns:svg="http://www.w3.org/2000/svg"></svg:svg>""".stripMargin
        assertTrue(fields(body("image/svg+xml", text.getBytes(StandardCharsets.UTF_8))).isEmpty)
      },
      test("SVG whose first element is not svg, or that is not UTF-8, is refused") {
        val html    = "<html><svg/></html>".getBytes(StandardCharsets.UTF_8)
        val broken  = bytes(0x3c, 0x73, 0x76, 0x67, 0x3e, 0xff, 0xfe)
        val svgLike = "<svgfoo/>".getBytes(StandardCharsets.UTF_8)
        assertTrue(
          fields(body("image/svg+xml", html)) == List("content"),
          fields(body("image/svg+xml", broken)) == List("content"),
          fields(body("image/svg+xml", svgLike)) == List("content")
        )
      }
    ) + suite("content rules")(
      test("100 KiB is accepted and one byte more is refused") {
        val exact = png ++ Array.fill(102400 - png.length)(0.toByte)
        assertTrue(exact.length == 102400, fields(body("image/png", exact)).isEmpty, fields(body("image/png", exact :+ 0.toByte)) == List("content"))
      },
      test("empty content and content that is not base64 are refused") {
        assertTrue(
          fields(IconUploadBody("image/png", "", Nil, Nil)) == List("content"),
          fields(IconUploadBody("image/png", "not base64!", Nil, Nil)) == List("content")
        )
      },
      test("an unknown content type is reported without checking the signature") {
        assertTrue(fields(body("image/gif", png)) == List("contentType"))
      },
      test("the id is the SHA-256 of the bytes in lowercase hex") {
        val id = IconContent(IconContentType.from("image/png").get, Chunk.fromArray("abc".getBytes)).id
        assertTrue(id.value == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
      }
    ) + suite("purposes and keywords")(
      test("purposes: at most four, no repeats, known names") {
        val tooMany = List("Accounts", "Categories", "Assets", "Subjects", "Accounts")
        assertTrue(
          fields(body("image/png", png, purposes = tooMany)).sorted == List("purposes", "purposes[4]"),
          fields(body("image/png", png, purposes = List("Accounts", "Accounts"))) == List("purposes[1]"),
          fields(body("image/png", png, purposes = List("Folders"))) == List("purposes[0]"),
          fields(body("image/png", png, purposes = List("Accounts", "Subjects"))).isEmpty
        )
      },
      test("keywords: at most 20, each 1-32 characters after trimming") {
        val many = (1 to 21).map(i => s"k$i").toList
        assertTrue(
          fields(body("image/png", png, keywords = many)) == List("keywords"),
          fields(body("image/png", png, keywords = List("  ", "x" * 33, " ok "))) == List("keywords[0]", "keywords[1]"),
          fields(body("image/png", png, keywords = List("x" * 32))).isEmpty
        )
      },
      test("keywords repeat case-insensitively but keep their case") {
        val ok = IconBodyValidation.upload.run(body("image/png", png, keywords = List(" Банк ", "картка"))).toEither.toOption
        assertTrue(
          fields(body("image/png", png, keywords = List("банк", "Банк", "БАНК"))) == List("keywords[1]", "keywords[2]"),
          ok.map(_.keywords.map(_.value)).contains(List("Банк", "картка"))
        )
      },
      test("invalid fields are reported together") {
        val found = violations(IconUploadBody("image/gif", "not base64!", List("Accounts", "Accounts"), List("банк", "Банк")))
        assertTrue(
          found.map(_.field) == List("contentType", "content", "purposes[1]", "keywords[1]"),
          found.head.rule == Rule.OneOf(List("image/png", "image/jpeg", "image/webp", "image/avif", "image/svg+xml"))
        )
      },
      test("the edit body has the same purpose and keyword rules") {
        val result = IconBodyValidation.edit.run(IconEditBody(List("Accounts", "Accounts"), List("a", "A"))).toEither.left.map(_.toList)
        assertTrue(result == Left(List(FieldViolation("purposes[1]", Rule.Unique), FieldViolation("keywords[1]", Rule.Unique))))
      }
    )
  )
}
