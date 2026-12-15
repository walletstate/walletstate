package online.walletstate.testkit

import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json

final case class TestResponse(status: Status, headers: Headers, body: String, bytes: Chunk[Byte] = Chunk.empty) {
  lazy val json: Json = body.fromJson[Json].fold(e => throw new IllegalStateException(s"$e: $body"), identity)

  def at(path: String*): Option[Json] =
    path.foldLeft(Option(json)) {
      case (Some(obj: Json.Obj), key) => obj.get(key)
      case _                          => None
    }

  def str(path: String*): Option[String] = at(path*).collect { case Json.Str(s) => s }
}

object TestHttp {
  def url(s: String): URL = URL.decode(s).toOption.getOrElse(throw new IllegalArgumentException(s))

  def run[R](routes: Routes[R, Response], request: Request): RIO[R, TestResponse] =
    ZIO.scoped(routes.runZIO(request)).flatMap { r =>
      r.body.asArray.map(arr => TestResponse(r.status, r.headers, new String(arr, java.nio.charset.StandardCharsets.UTF_8), Chunk.fromArray(arr)))
    }
}
