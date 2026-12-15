package online.walletstate.common.http

import zio.*
import zio.http.*

/** The access log: one line per request. Routes whose last path segment is a secret are logged with it replaced by `***`. */
object RequestLogging {

  /** The path with the segment after any of `secretPrefixes` (path prefixes without a trailing slash) hidden. */
  def maskPath(path: String, secretPrefixes: List[String]): String =
    secretPrefixes.collectFirst { case prefix if path.startsWith(s"$prefix/") => s"$prefix/***" }.getOrElse(path)

  def middleware(secretPrefixes: List[String]): Middleware[Any] = new Middleware[Any] {
    def apply[Env1, Err](routes: Routes[Env1, Err]): Routes[Env1, Err] =
      routes.transform { h =>
        Handler.fromFunctionZIO[Request] { request =>
          for {
            start    <- Clock.instant
            response <- ZIO.scoped[Env1](h(request)).tap(log(request, start, _)).tapError(log(request, start, _))
          } yield response
        }
      }

    private def log(request: Request, start: java.time.Instant, response: Response): UIO[Unit] =
      for {
        end <- Clock.instant
        in  <- sizeOf(request.body)
        out <- sizeOf(response.body)
        _   <- ZIO.logAnnotate(
          Set(
            LogAnnotation("status_code", response.status.text),
            LogAnnotation("method", request.method.toString),
            LogAnnotation("url", maskPath(request.url.encode, secretPrefixes)),
            LogAnnotation("duration_ms", java.time.Duration.between(start, end).toMillis.toString)
          ) ++ in.map(n => LogAnnotation("request_size", n.toString)) ++ out.map(n => LogAnnotation("response_size", n.toString))
        )(ZIO.log("Http request served"))
      } yield ()

    private def sizeOf(body: Body): UIO[Option[Int]] = if (body.isComplete) body.asChunk.map(c => Some(c.size)).orElse(ZIO.none) else ZIO.none
  }
}
