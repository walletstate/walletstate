package online.walletstate.testkit

import zio.*
import zio.http.*

/** An HTTP server on a free local port that stands in for a price source. */
object StubServer {

  /** Serves `routes` while `use` runs; the argument is the base url. */
  def serving[R, E, A](routes: Routes[Any, Response])(use: String => ZIO[R, E, A]): ZIO[R, E | Throwable, A] =
    Server.install(routes).flatMap(port => use(s"http://127.0.0.1:$port")).provideSomeLayer[R](Server.defaultWith(_.port(0)))

  /** The routes with a log of the requests they got, oldest last. */
  def logged(routes: Routes[Any, Response]): UIO[(Routes[Any, Response], Ref[List[Request]])] =
    Ref.make(List.empty[Request]).map { log =>
      (routes.transform(h => Handler.fromFunctionZIO[Request](request => log.update(request :: _) *> ZIO.scoped(h(request)))), log)
    }

  def resource(name: String): String =
    scala.io.Source.fromResource(s"marketdata/$name")(using scala.io.Codec.UTF8).mkString
}
