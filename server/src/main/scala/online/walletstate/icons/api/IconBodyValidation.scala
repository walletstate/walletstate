package online.walletstate.icons.api

import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import zio.Chunk
import zio.prelude.Validation

import java.util.{Base64, Locale}
import scala.util.Try

object IconBodyValidation {

  private val Base64Rule = Rule.Pattern("base64")
  private val ImageRule  = Rule.Pattern("image")

  private def decoded(raw: String): Either[Rule, Chunk[Byte]] =
    Try(Base64.getDecoder.decode(raw.trim)).toOption match {
      case None                                               => Left(Base64Rule)
      case Some(bytes) if bytes.isEmpty                       => Left(Rule.Required)
      case Some(bytes) if bytes.length > IconContent.MaxBytes => Left(Rule.MaxLength(IconContent.MaxBytes))
      case Some(bytes)                                        => Right(Chunk.fromArray(bytes))
    }

  // The bytes must match the declared type; when the type itself is invalid only the other rules apply.
  private val content: Validator[IconUploadBody, Chunk[Byte]] =
    Validator(
      List(Rule.Required, Rule.MaxLength(IconContent.MaxBytes), Base64Rule, ImageRule).map(FieldViolation("content", _)),
      in =>
        decoded(in.content) match {
          case Left(rule)   => Validation.fail(FieldViolation("content", rule))
          case Right(bytes) =>
            if (IconContentType.from(in.contentType).exists(!_.matches(bytes))) Validation.fail(FieldViolation("content", ImageRule))
            else Validation.succeed(bytes)
        }
    )

  private def purposes[In](get: In => List[String]): Validator[In, List[IconPurpose]] =
    Validator(
      Validator.field("purposes", get, Constraint.size[String](maxLength = IconPurpose.Max)),
      Validator.eachValue("purposes", get, IconPurpose.constraint),
      Validator.unique("purposes", get, (p: String) => p.trim)
    )((_, values, _) => values)

  private def keywords[In](get: In => List[String]): Validator[In, List[IconKeyword]] =
    Validator(
      Validator.field("keywords", get, Constraint.size[String](maxLength = IconKeyword.Max)),
      Validator.eachValue("keywords", get, IconKeyword.constraint),
      Validator.unique("keywords", get, (k: String) => k.trim.toLowerCase(Locale.ROOT))
    )((_, values, _) => values)

  val upload: Validator[IconUploadBody, NewIcon] =
    Validator(
      Validator.field("contentType", (b: IconUploadBody) => b.contentType, IconContentType.constraint),
      content,
      purposes[IconUploadBody](_.purposes),
      keywords[IconUploadBody](_.keywords)
    )((tpe, bytes, ps, ks) => NewIcon(IconContent(tpe, bytes), ps, ks))

  val edit: Validator[IconEditBody, IconEdit] =
    Validator(purposes[IconEditBody](_.purposes), keywords[IconEditBody](_.keywords))(IconEdit.apply)
}
