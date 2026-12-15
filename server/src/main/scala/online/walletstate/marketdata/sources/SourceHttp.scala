package online.walletstate.marketdata.sources

import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json

import java.time.LocalDate
import java.time.format.DateTimeFormatter

/** A source could not give an answer; the message goes to the run's problems. */
final case class SourceError(message: String)

/**
 * GET requests to a source: spaced by the throttle, a `429` or `5xx` answer retried after each of the pauses (the larger of the pause and the
 * answer's `Retry-After`), anything else not `2xx` fails.
 */
final case class SourceHttp(client: Client, throttle: Throttle, userAgent: String, retryPauses: List[Duration]) {

  def get(url: String, headers: Headers = Headers.empty): IO[SourceError, String] = attempt(url, headers, retryPauses)

  def getJson(url: String, headers: Headers = Headers.empty): IO[SourceError, Json] =
    get(url, headers).flatMap(body => ZIO.fromEither(body.fromJson[Json]).mapError(_ => SourceError("The answer is not JSON")))

  private enum Answer {
    case Body(text: String)
    case Retry(after: Duration, reason: String)
    case Failed(reason: String)
  }

  private def attempt(url: String, headers: Headers, pauses: List[Duration]): IO[SourceError, String] =
    throttle.run(fetch(url, headers)).flatMap {
      case Answer.Body(text)           => ZIO.succeed(text)
      case Answer.Failed(reason)       => ZIO.fail(SourceError(reason))
      case Answer.Retry(after, reason) =>
        pauses match {
          case pause :: rest => ZIO.sleep(if (after > pause) after else pause) *> attempt(url, headers, rest)
          case Nil           => ZIO.fail(SourceError(reason))
        }
    }

  private def fetch(url: String, headers: Headers): UIO[Answer] =
    ZIO
      .fromEither(URL.decode(url))
      .flatMap { parsed =>
        client
          .batched(Request.get(parsed).addHeader("user-agent", userAgent).addHeaders(headers))
          .timeoutFail(new java.util.concurrent.TimeoutException("timed out"))(30.seconds)
          .flatMap(response => response.body.asString.map(body => answer(response, body)))
      }
      .catchAll(e => ZIO.succeed(Answer.Failed(s"The request failed: ${Option(e.getMessage).getOrElse(e.getClass.getSimpleName)}")))

  private def answer(response: Response, body: String): Answer = {
    val code = response.status.code
    if (response.status.isSuccess) Answer.Body(body)
    else if (code == 429 || code >= 500) Answer.Retry(retryAfter(response), s"The source answered $code")
    else Answer.Failed(s"The source answered $code")
  }

  private def retryAfter(response: Response): Duration =
    response.headers.get("retry-after").flatMap(_.trim.toLongOption).fold(Duration.Zero)(s => math.min(s, SourceHttp.MaxRetryAfter.toSeconds).seconds)
}

object SourceHttp {

  /** The longest `Retry-After` that is honoured. */
  val MaxRetryAfter: Duration = 60.seconds

  /** The pauses before the first, second and third retry. */
  val DefaultPauses: List[Duration] = List(5.seconds, 15.seconds, 45.seconds)

  val BasicDate: DateTimeFormatter = DateTimeFormatter.BASIC_ISO_DATE

  def basic(date: LocalDate): String = BasicDate.format(date)

  /** A JSON number or numeric text as a decimal. */
  def decimal(json: Json): Option[BigDecimal] = json match {
    case Json.Num(n) => Some(BigDecimal(n))
    case Json.Str(s) => scala.util.Try(BigDecimal(s.trim)).toOption
    case _           => None
  }

  def text(json: Option[Json]): Option[String] = json.collect { case Json.Str(s) => s }
}
