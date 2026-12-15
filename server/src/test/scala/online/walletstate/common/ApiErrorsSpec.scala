package online.walletstate.common

import online.walletstate.common.config.ConfigSource
import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestHttp, TestResponse}
import online.walletstate.testkit.probe.*
import zio.*
import zio.http.*
import zio.test.*

import scala.compiletime.testing.typeCheckErrors

object ApiErrorsSpec extends ZIOSpecDefault {

  private def call(request: Request) = TestHttp.run(ProbeEndpoints.routes, request)

  def spec = suite("Typed errors on the API")(
    test("declared error is returned with its status and body") {
      for {
        r <- call(Request.get(TestHttp.url("/probe/43")))
      } yield assertTrue(
        r.status == Status.NotFound,
        r.str("error").contains("ProbeNotFound"),
        r.str("message").contains("Probe 43 not found"),
        r.str("details", "id").contains("43")
      )
    },
    test("several errors with the same status on one endpoint") {
      for {
        locked <- call(Request.delete(TestHttp.url("/probe/1")))
        owned  <- call(Request.delete(TestHttp.url("/probe/2")))
      } yield assertTrue(
        locked.status == Status.Forbidden,
        locked.str("error").contains("ProbeLocked"),
        owned.status == Status.Forbidden,
        owned.str("error").contains("ProbeOwnedByOther"),
        owned.str("details", "owner").contains("7")
      )
    },
    test("a paged list answers with an empty page") {
      for {
        r <- call(Request.get(TestHttp.url("/probe?kind=Small&limit=5")))
      } yield assertTrue(r.status == Status.Ok, r.at("items").exists(_.toString == "[]"))
    },
    test("an invalid query is answered with every violation") {
      for {
        r <- call(Request.get(TestHttp.url("/probe?kind=Huge&limit=500")))
      } yield assertTrue(
        r.status == Status.BadRequest,
        r.str("error").contains("ValidationFailed"),
        r.at("details", "fields").exists(_.toString.contains(""""field":"kind[0]"""")),
        r.at("details", "fields").exists(_.toString.contains(""""field":"limit""""))
      )
    },
    test("an invalid body is answered with ValidationFailed before the declared errors") {
      for {
        r <- call(
          Request.put(
            TestHttp.url("/probe/3/label"),
            Body.fromString("""{"code":"bad code","name":"x","tags":[{"key":"a","value":"1"},{"key":"a","value":"2"}]}""")
          )
        )
      } yield assertTrue(
        r.status == Status.BadRequest,
        r.str("error").contains("ValidationFailed"),
        r.at("details", "fields").exists(_.toString.contains(""""field":"tags[1].key"""))
      )
    },
    test("a valid body reaches the declared error") {
      for {
        r <- call(Request.put(TestHttp.url("/probe/3/label"), Body.fromString("""{"code":"ABC","name":"first","tags":[]}""")))
      } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("ProbeNotFound"))
    },
    test("the session endpoint sets a Secure cookie behind an HTTPS proxy") {
      for {
        plain  <- call(Request.post(TestHttp.url("/probe/session"), Body.empty))
        secure <- call(Request.post(TestHttp.url("/probe/session"), Body.empty).addHeader("X-Forwarded-Proto", "https"))
        cookie = (r: TestResponse) => r.headers.rawHeader("set-cookie").getOrElse("")
      } yield assertTrue(
        plain.status == Status.Ok,
        cookie(plain).startsWith("auth=probe-token"),
        !cookie(plain).contains("Secure"),
        cookie(secure).contains("Secure")
      )
    },
    test("undeclared error does not compile") {
      val errors = typeCheckErrors(
        "ProbeEndpoints.get.implement(id => (ZIO.fail(ProbeLocked()): IO[ProbeLocked, Probe]))"
      )
      assertTrue(errors.nonEmpty)
    },
    test("error without category does not compile") {
      val errors = typeCheckErrors(
        """
        import online.walletstate.common.http.ApiErrors.*
        zio.http.endpoint.Endpoint(zio.http.RoutePattern.GET / "x").out[String].errors[ProbeUncategorized]
        """
      )
      assertTrue(errors.exists(_.message.contains("no category")))
    },
    test("an error covered by another member of the union does not compile") {
      val errors = typeCheckErrors(
        """
        import online.walletstate.common.http.ApiErrors.*
        zio.http.endpoint.Endpoint(zio.http.RoutePattern.GET / "x").out[String].errors[online.walletstate.common.errors.Forbidden | ProbeLocked]
        """
      )
      assertTrue(errors.exists(_.message.contains("already covered by")))
    },
    test("a member that is not an AppError does not compile") {
      val errors = typeCheckErrors(
        """
        import online.walletstate.common.http.ApiErrors.*
        zio.http.endpoint.Endpoint(zio.http.RoutePattern.GET / "x").out[String].errors[ProbeLocked | String]
        """
      )
      assertTrue(errors.exists(_.message.contains("is not an AppError")))
    },
    test("the order of a union does not change the codec") {
      import online.walletstate.common.http.ApiErrors.*
      val a = zio.http.endpoint.Endpoint(zio.http.RoutePattern.GET / "x").out[String]
        .errors[ProbeOwnedByOther | ProbeNotFound | ProbeLocked]
      val b = zio.http.endpoint.Endpoint(zio.http.RoutePattern.GET / "x").out[String]
        .errors[ProbeLocked | ProbeNotFound | ProbeOwnedByOther]
      val doc = (e: zio.http.endpoint.Endpoint[?, ?, ?, ?, ?]) =>
        zio.http.endpoint.openapi.OpenAPIGen.fromEndpoints("t", "0", e).toJson
      assertTrue(doc(a) == doc(b))
    }
  ).provide(Snowflake.layer.orDie) @@ TestAspect.withConfigProvider(ConfigSource.providerFor(Map.empty))
}
