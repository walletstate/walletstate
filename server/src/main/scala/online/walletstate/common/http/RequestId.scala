package online.walletstate.common.http

import zio.*
import zio.http.*

object RequestId {
  val HeaderName = "X-Request-Id"

  def of(request: Request): String = request.rawHeader(HeaderName).getOrElse("unknown")

  val middleware: Middleware[Any] = new Middleware[Any] {
    def apply[Env1, Err](routes: Routes[Env1, Err]): Routes[Env1, Err] =
      routes.transform { h =>
        Handler.fromFunctionZIO[Request] { request =>
          for {
            id <-
              ZIO.fromOption(request.rawHeader(HeaderName).filter(_.nonEmpty)).orElse(Random.nextUUID.map(_.toString))
            response <- ZIO.logAnnotate("requestId", id) {
              ZIO
                .scoped[Env1](h(request.addHeader(HeaderName, id)))
                .mapBoth(_.addHeader(HeaderName, id), _.addHeader(HeaderName, id))
            }
          } yield response
        }
      }
  }
}
