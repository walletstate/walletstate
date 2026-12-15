package online.walletstate.common.http

import online.walletstate.common.errors.InvalidRequest
import zio.http.codec.{Combiner, Doc, HeaderCodec, HttpCodec, HttpCodecError, HttpCodecType}
import zio.http.endpoint.{AuthType, Endpoint}
import zio.http.{Header, Status}

/** Decoding failures of every endpoint as `InvalidRequest` (400), with zio-http's message and failure name. */
object InvalidRequestCodec {

  def reasonOf(e: HttpCodecError): String = e match {
    case HttpCodecError.CustomError(name, _) => name
    case other                               => other.getClass.getSimpleName.stripSuffix("$")
  }

  val codec: HttpCodec[HttpCodecType.ResponseType, HttpCodecError] =
    HttpCodec
      .error[ErrorBody[InvalidRequest]](Status.BadRequest)(using ApiErrors.bodySchema[InvalidRequest])
      .transform[HttpCodecError](b => HttpCodecError.CustomError(b.details.reason, b.message))(e =>
        ErrorBody(ApiErrors.codeOf[InvalidRequest], e.getMessage(), InvalidRequest(reasonOf(e)))
      )
}

/** A module's endpoint declarations, named for the OpenAPI document and the web client; the helpers come along. */
trait WalletStateEndpoints {
  export WalletStateEndpoints.{description, forwardedProto, setsAuthCookie, summary, walletStateEndpoint}

  def endpoints: List[ApiOperation]
}

object WalletStateEndpoints {

  /** Set by the TLS-terminating proxy; decides whether the auth cookie is `Secure`. */
  val forwardedProto: HeaderCodec[Option[String]] = HeaderCodec.headerAs[String]("x-forwarded-proto").optional

  extension [P, I, E, O, A <: AuthType](ep: Endpoint[P, I, E, O, A]) {
    def walletStateEndpoint(tag: String): Endpoint[P, I, E, O, A] =
      ep.tag(tag).outCodecError(InvalidRequestCodec.codec)

    /** A one-sentence summary of the operation, for the OpenAPI document and the MCP tool title. */
    def summary(text: String): Endpoint[P, I, E, O, A] = ep ?? Doc.Header(text, EndpointDocs.SummaryLevel)

    /** What the operation does, written for an AI assistant: units, sign conventions, where the ids it needs come from. */
    def description(text: String): Endpoint[P, I, E, O, A] = ep ?? Doc.p(text)

    /** Takes `X-Forwarded-Proto` as the last input and returns the auth cookie as the last output. */
    def setsAuthCookie(using
        in: Combiner[I, Option[String]],
        out: Combiner[O, Header.SetCookie]
    ): Endpoint[P, in.Out, E, out.Out, A] =
      ep.header(forwardedProto)(using in).outHeader(HeaderCodec.setCookie)(using out)
  }
}

/** The summary and the description an endpoint declares, read back from its documentation. */
object EndpointDocs {

  /** The summary is the header of the documentation, the description its paragraphs. */
  val SummaryLevel: Int = 4

  private def parts(doc: Doc): List[Doc] = doc match {
    case Doc.Sequence(left, right) => parts(left) ++ parts(right)
    case Doc.Tagged(inner, _)      => parts(inner)
    case Doc.Empty                 => Nil
    case other                     => List(other)
  }

  def summaryOf(endpoint: Endpoint[?, ?, ?, ?, ?]): Option[String] =
    parts(endpoint.documentation).collectFirst { case Doc.Header(text, _) => text.trim }.filter(_.nonEmpty)

  def descriptionOf(endpoint: Endpoint[?, ?, ?, ?, ?]): Option[String] =
    Option(parts(endpoint.documentation).collect { case p: Doc.Paragraph =>
      p.toPlaintext().replaceAll("\u001b\\[[0-9;]*m", "").replaceAll("\\s*\\n\\s*", " ").trim
    }.mkString(" ")).filter(_.nonEmpty)
}
