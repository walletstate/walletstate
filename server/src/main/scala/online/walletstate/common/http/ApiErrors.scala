package online.walletstate.common.http

import online.walletstate.common.errors.*
import online.walletstate.common.validation.{BodyValidator, ValidationFailed}
import zio.ZNothing
import zio.http.{Response, Status}
import zio.http.codec.{HttpCodec, HttpCodecType}
import zio.http.endpoint.{AuthType, Endpoint}
import zio.schema.codec.JsonCodec
import zio.schema.{DeriveSchema, Schema, TypeId}

import scala.compiletime.{constValue, erasedValue, error, summonFrom, summonInline}
import scala.quoted.*
import scala.deriving.Mirror
import scala.reflect.ClassTag

final case class ErrorBody[D](error: String, message: String, details: D)

object ApiErrors {

  inline def codeOf[E]: String = summonFrom { case m: Mirror.ProductOf[E] => constValue[m.MirroredLabel] }

  inline def statusOf[E]: Status =
    inline erasedValue[E] match {
      case _: Unauthorized => Status.Unauthorized
      case _: NotFound     => Status.NotFound
      case _: Forbidden    => Status.Forbidden
      case _: Conflict     => Status.Conflict
      case _: Invalid      => Status.BadRequest
      case _               => error("Error type has no category (Unauthorized / NotFound / Forbidden / Conflict / Invalid)")
    }

  /** The status of an error known only at run time (middleware); the same mapping as `statusOf`. */
  def status(e: AppError): Status = e match {
    case _: Unauthorized => Status.Unauthorized
    case _: NotFound     => Status.NotFound
    case _: Forbidden    => Status.Forbidden
    case _: Conflict     => Status.Conflict
    case _: Invalid      => Status.BadRequest
    case _               => Status.InternalServerError
  }

  /** The error code of an error known only at run time: its class name, as `codeOf`. */
  def code(e: AppError): String = e.getClass.getSimpleName.stripSuffix("$")

  /** `{ error, message, details }` with `details` the error's fields, as an OpenAPI component named `<Code>Error`. */
  inline def bodySchema[E]: Schema[ErrorBody[E]] = {
    val code: String         = codeOf[E]
    given details: Schema[E] = DeriveSchema.gen[E]
    Schema.CaseClass3[String, String, E, ErrorBody[E]](
      TypeId.parse(s"online.walletstate.api.${code}Error"),
      Schema.Field("error", Schema[String], get0 = (b: ErrorBody[E]) => b.error, set0 = (b: ErrorBody[E], v: String) => b.copy(error = v)),
      Schema.Field("message", Schema[String], get0 = (b: ErrorBody[E]) => b.message, set0 = (b: ErrorBody[E], v: String) => b.copy(message = v)),
      Schema.Field("details", details, get0 = (b: ErrorBody[E]) => b.details, set0 = (b: ErrorBody[E], v: E) => b.copy(details = v)),
      (e: String, m: String, d: E) => ErrorBody(e, m, d)
    )
  }

  /** A response for an error raised outside an endpoint (routing), in the same shape and status as a declared one. */
  inline def response[E <: AppError](e: E): Response =
    Response.json(JsonCodec.jsonEncoder(bodySchema[E]).encodeJson(ErrorBody(codeOf[E], e.message, e)).toString).status(statusOf[E])

  inline def codec[E]: HttpCodec[HttpCodecType.ResponseType, E] = codecWith[E](summonInline[Example[E]].value)

  /** The `ValidationFailed` codec of an endpoint whose body `validator` checks; its example lists every violation the fields can produce. */
  def validationCodec(validator: BodyValidator[?, ?, ?]): HttpCodec[HttpCodecType.ResponseType, ValidationFailed] =
    codecWith[ValidationFailed](ValidationFailed(validator.fields))

  inline def codecWith[E](example: E): HttpCodec[HttpCodecType.ResponseType, E] = {
    val code: String               = codeOf[E]
    val body: Schema[ErrorBody[E]] = bodySchema[E]
    val schema: Schema[E]          = body.transformOrFail(
      b => if (b.error == code) Right(b.details) else Left(s"Expected error $code, got ${b.error}"),
      e => Right(ErrorBody(code, e.asInstanceOf[AppError].message, e))
    )
    HttpCodec.error[E](statusOf[E])(using schema).examples(code -> example)
  }

  /**
   * The codec of a union of errors: one codec per member, in name order, so the contract does not depend on how the union is written. A member that
   * is not an `AppError`, or one covered by another member, is a compile error.
   */
  inline def union[U]: HttpCodec[HttpCodecType.ResponseType, U] = ${ unionImpl[U] }

  private def unionImpl[U: Type](using Quotes): Expr[HttpCodec[HttpCodecType.ResponseType, U]] = {
    import quotes.reflect.*

    def members(t: TypeRepr): List[TypeRepr] = t.dealias match {
      case OrType(left, right) => members(left) ++ members(right)
      case other               => List(other)
    }

    val all = members(TypeRepr.of[U])
    all.find(t => !(t <:< TypeRepr.of[AppError])).foreach { t =>
      report.errorAndAbort(s"${t.show} is not an AppError")
    }
    for (a <- all; b <- all if !(a =:= b) && a <:< b)
      report.errorAndAbort(s"${a.show} is already covered by ${b.show}; list each error once")
    val sorted = all.foldLeft(List.empty[TypeRepr])((acc, t) => if (acc.exists(_ =:= t)) acc else acc :+ t)
      .sortBy(_.typeSymbol.fullName)

    def build(ts: List[TypeRepr]): Expr[HttpCodec[HttpCodecType.ResponseType, ?]] = ts match {
      case head :: Nil =>
        head.asType match { case '[h] => '{ codec[h] } }
      case head :: rest =>
        head.asType match {
          case '[h] =>
            rest.reduceLeft(OrType(_, _)).asType match {
              case '[r] =>
                val restCodec = build(rest).asExprOf[HttpCodec[HttpCodecType.ResponseType, r]]
                '{
                  val ct = summonInline[ClassTag[h]]
                  (codec[h] | $restCodec).transform[h | r](_.merge) { v =>
                    if (ct.runtimeClass.isInstance(v)) Left(v.asInstanceOf[h]) else Right(v.asInstanceOf[r])
                  }
                }
            }
        }
      case Nil => report.errorAndAbort("List at least one error")
    }

    '{ ${ build(sorted) }.asInstanceOf[HttpCodec[HttpCodecType.ResponseType, U]] }
  }

  extension [P, I, O, A <: AuthType](ep: Endpoint[P, I, ZNothing, O, A]) {
    inline def errors[U]: Endpoint[P, I, U, O, A] = ep.copy(error = union[U])
  }

  extension [P, I, E, O, A <: AuthType](ep: Endpoint[P, I, E, O, A]) {

    /** The body is checked by `validator` (in the routes): the endpoint can also fail with `ValidationFailed`. */
    inline def validates(validator: BodyValidator[?, ?, ?]): Endpoint[P, I, E | ValidationFailed, O, A] =
      inline erasedValue[E] match {
        case _: Nothing =>
          ep.copy(error = validationCodec(validator).asInstanceOf[HttpCodec[HttpCodecType.ResponseType, E | ValidationFailed]])
        case _ =>
          ep.copy(error = (validationCodec(validator) | ep.error).transform[E | ValidationFailed](_.merge) {
            case failed: ValidationFailed => Left(failed)
            case other                    => Right(other.asInstanceOf[E])
          })
      }
  }
}
