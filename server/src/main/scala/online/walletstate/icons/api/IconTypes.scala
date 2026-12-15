package online.walletstate.icons.api

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import zio.Chunk
import zio.schema.{DeriveSchema, Schema}

import java.nio.ByteBuffer
import java.nio.charset.{CharacterCodingException, CodingErrorAction, StandardCharsets}
import java.security.MessageDigest
import java.time.Instant
import scala.annotation.tailrec

enum IconScope {
  case Global, Wallet
}

object IconScope extends EnumCompanion[IconScope] {
  given Schema[IconScope] = DeriveSchema.gen[IconScope]
}

/** The kinds of form an icon is meant for; the picker lists the icons of the form's purpose first. */
enum IconPurpose {
  case Accounts, Categories, Assets, Subjects
}

object IconPurpose extends EnumCompanion[IconPurpose] {
  val Max: Int = 4

  given Schema[IconPurpose] = DeriveSchema.gen[IconPurpose]
}

/** A word to find an icon by; the case is kept as typed. */
opaque type IconKeyword = String

object IconKeyword extends ValueCompanion[String, IconKeyword](Constraint.text(maxLength = 32)) {
  val Max: Int = 20

  given Example[IconKeyword] = Example.of("банк")
}

/** One of the accepted image media types. */
opaque type IconContentType = String

object IconContentType
    extends ValueCompanion[String, IconContentType](
      Constraint.oneOf("image/png", "image/jpeg", "image/webp", "image/avif", "image/svg+xml")
    ) {
  private val Svg = "image/svg+xml"

  given Example[IconContentType] = Example.of("image/png")

  extension (t: IconContentType) {

    /** Whether the bytes start like a file of this type. */
    def matches(bytes: Chunk[Byte]): Boolean = (t: String) match {
      case "image/png"  => startsWith(bytes, 0, 0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a)
      case "image/jpeg" => startsWith(bytes, 0, 0xff, 0xd8, 0xff)
      case "image/webp" => startsWith(bytes, 0, 'R', 'I', 'F', 'F') && startsWith(bytes, 8, 'W', 'E', 'B', 'P')
      case "image/avif" => avif(bytes)
      case Svg          => svg(bytes)
      case _            => false
    }
  }

  private def startsWith(bytes: Chunk[Byte], offset: Int, expected: Int*): Boolean =
    bytes.length >= offset + expected.length && expected.zipWithIndex.forall((b, i) => (bytes(offset + i) & 0xff) == b)

  // An `ftyp` box whose major or compatible brands include `avif` or `avis`.
  private def avif(bytes: Chunk[Byte]): Boolean =
    startsWith(bytes, 4, 'f', 't', 'y', 'p') && {
      val size   = ByteBuffer.wrap(bytes.take(4).toArray).getInt & 0xffffffffL
      val end    = if (size < 16 || size > bytes.length) bytes.length.toLong else size
      val brands = (8L until end - 3 by 4).map(i => new String(bytes.slice(i.toInt, i.toInt + 4).toArray, StandardCharsets.ISO_8859_1))
      brands.exists(b => b == "avif" || b == "avis")
    }

  private val Element = "(?s)<(?:[A-Za-z_][\\w.-]*:)?svg(?:[\\s/>]).*".r

  // UTF-8 text whose first element, after a declaration, comments and a doctype, is `svg`.
  private def svg(bytes: Chunk[Byte]): Boolean = {
    val decoder = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
    val text    =
      try Some(decoder.decode(ByteBuffer.wrap(bytes.toArray)).toString.stripPrefix("﻿"))
      catch { case _: CharacterCodingException => None }
    text.exists(t => Element.matches(prolog(t)))
  }

  @tailrec
  private def prolog(s: String): String = {
    val t = s.dropWhile(_.isWhitespace)
    if (t.startsWith("<?")) prolog(after(t, "?>"))
    else if (t.startsWith("<!--")) prolog(after(t, "-->"))
    else if (t.regionMatches(true, 0, "<!DOCTYPE", 0, 9)) prolog(doctypeEnd(t))
    else t
  }

  private def after(s: String, end: String): String = {
    val i = s.indexOf(end)
    if (i < 0) "" else s.substring(i + end.length)
  }

  // A doctype may hold an internal subset in brackets, which may contain `>`.
  private def doctypeEnd(s: String): String = {
    @tailrec def go(i: Int, depth: Int): Int =
      if (i >= s.length) s.length
      else
        s(i) match {
          case '['               => go(i + 1, depth + 1)
          case ']'               => go(i + 1, depth - 1)
          case '>' if depth <= 0 => i + 1
          case _                 => go(i + 1, depth)
        }
    s.substring(go(0, 0))
  }
}

/** The bytes of an icon with their type. */
final case class IconContent(contentType: IconContentType, bytes: Chunk[Byte]) {

  /** The SHA-256 of the bytes as lowercase hex: the icon's id. */
  def id: IconId = {
    val hex = MessageDigest.getInstance("SHA-256").digest(bytes.toArray).map(b => f"${b & 0xff}%02x").mkString
    IconId.from(hex).getOrElse(throw new IllegalStateException(s"Invalid icon hash $hex"))
  }
}

object IconContent {
  val MaxBytes: Int = 102400
}

/** An upload that passed validation. */
final case class NewIcon(content: IconContent, purposes: List[IconPurpose], keywords: List[IconKeyword])

/** An edit that passed validation. */
final case class IconEdit(purposes: List[IconPurpose], keywords: List[IconKeyword])

/** The picture of an icon as served. */
final case class IconFile(contentType: IconContentType, bytes: Chunk[Byte])

/** An icon as the API shows it: the wallet it belongs to and its bytes are left out. */
final case class IconView(
    id: IconId,
    scope: IconScope,
    contentType: IconContentType,
    purposes: List[IconPurpose],
    keywords: List[IconKeyword],
    createdAt: Instant
)

object IconView {
  given Schema[IconView] = DeriveSchema.gen[IconView]
}

/** The result of an upload: `created` is false when the picture was already visible. */
final case class UploadedIcon(icon: IconView, created: Boolean)
