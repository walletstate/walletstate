package online.walletstate.arch

import online.walletstate.{ApiContract, WalletStateServer}
import online.walletstate.common.http.{ApiLevel, ApiOperation, EndpointDocs, WalletStateRoutes}
import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{Snapshot, TestApp, TestPostgres}
import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints.*
import online.walletstate.testkit.probe.*
import zio.http.*
import zio.http.endpoint.Endpoint
import zio.*
import zio.test.*

object ContractSpec extends ZIOSpecDefault {

  val ProbeOpenApiFile = "probe-openapi.snapshot.json"

  def openApiJson(endpoints: List[ApiOperation]) =
    WalletStateServer.openApi(endpoints, version = "snapshot").toJsonPretty + "\n"

  def spec = suite("Contract")(
    test("the probe OpenAPI document matches the committed snapshot") {
      val result = Snapshot.check(ProbeOpenApiFile, openApiJson(ProbeEndpoints.endpoints))
      assertTrue(result.isEmpty)
    },
    test("a validating endpoint documents every violation its fields can produce") {
      val json    = zio.json.ast.Json.decoder.decodeJson(openApiJson(ProbeEndpoints.endpoints)).toOption
      val example = json.flatMap(
        _.get(
          zio.json.ast.JsonCursor.field("paths").isObject.field("/probe/{id}/label").isObject.field("put").isObject.field("responses").isObject
            .field("400").isObject.field("content").isObject.field("application/json").isObject.field("examples").isObject
            .field("ValidationFailed").isObject.field("value")
        ).toOption
      ).map(_.toString).getOrElse("")
      assertTrue(
        example.contains("""{"field":"code","rule":{"kind":"pattern","format":"probeCode"}}"""),
        example.contains("""{"field":"name","rule":{"kind":"minLength","minLength":3}}"""),
        example.contains("""{"field":"name","rule":{"kind":"maxLength","maxLength":20}}"""),
        example.contains(""""field":"tags[].key"""")
      )
    },
    test("contract change is detected by the snapshot") {
      val without = ProbeEndpoints.endpoints.map { op =>
        if (op.name == "removeProbe") {
          Endpoint(RoutePattern.DELETE / "probe" / ProbeId.path("id"))
            .walletStateEndpoint("Probe")
            .out[Unit](Status.NoContent)
            .errors[ProbeNotFound | ProbeOwnedByOther]
            .operation("removeProbe", ApiLevel.Wallet)
        } else op
      }
      val diff = Snapshot.diff(openApiJson(ProbeEndpoints.endpoints), openApiJson(without))
      assertTrue(diff.exists(_.contains("ProbeLocked")))
    },
    test("a differing snapshot names the file that accepts it") {
      val result = Snapshot.check("missing.snapshot.txt", "actual\n")
      assertTrue(
        result.exists(_.contains("cp ")),
        java.nio.file.Files.readString(java.nio.file.Paths.get(sys.props("walletstate.snapshots.out"), "missing.snapshot.txt")) == "actual\n"
      )
    },
    test("every operation's level is the route group of its handler") {
      def key(pattern: RoutePattern[?]): String                    = s"${pattern.method} ${pattern.pathCodec.render}"
      def groups(r: WalletStateRoutes): Map[ApiLevel, Set[String]] =
        Map(
          ApiLevel.Public -> r.publicRoutes.routes.map(x => key(x.routePattern)).toSet,
          ApiLevel.User   -> r.userRoutes.routes.map(x => key(x.routePattern)).toSet,
          ApiLevel.Admin  -> r.adminRoutes.routes.map(x => key(x.routePattern)).toSet,
          ApiLevel.Wallet -> r.walletRoutes.routes.map(x => key(x.routePattern)).toSet
        )
      TestApp.server().map { s =>
        val wrong = for {
          routes <- s.modules.flatMap(_.routes)
          group = groups(routes)
          op <- routes.endpoints
          served = group.collect { case (level, keys) if keys.contains(key(op.endpoint.route)) => level }.toList
          if served != List(op.level)
        } yield s"${op.name}: declared ${op.level}, served by $served"
        assertTrue(wrong.isEmpty)
      }
    }.provideLayer(TestPostgres.layer.orDie ++ ZLayer(Snowflake.make(0L)).orDie),
    test("every wallet operation has a summary and a description") {
      val missing = ApiContract.endpoints.filter(_.level == ApiLevel.Wallet).filter { op =>
        EndpointDocs.summaryOf(op.endpoint).isEmpty || EndpointDocs.descriptionOf(op.endpoint).isEmpty
      }.map(_.name)
      assertTrue(missing.isEmpty)
    },
    test("only a GET or a declared read-only operation reads") {
      val writes = ApiContract.endpoints.filter(op => op.readOnly && op.endpoint.route.method != Method.GET).map(_.name)
      assertTrue(writes == List("previewMapper"))
    },
    test("the server serves exactly the contract's endpoints") {
      TestApp.server().map(s => assertTrue(openApiJson(s.endpoints) == openApiJson(ApiContract.endpoints)))
    }.provideLayer(TestPostgres.layer.orDie ++ ZLayer(Snowflake.make(0L)).orDie)
  )
}
