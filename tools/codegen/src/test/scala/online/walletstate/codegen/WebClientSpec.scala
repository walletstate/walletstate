package online.walletstate.codegen

import online.walletstate.common.errors.Forbidden
import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiLevel
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints.*
import online.walletstate.testkit.probe.*
import zio.http.*
import zio.http.endpoint.Endpoint
import zio.http.webclient.WebClientGen
import zio.test.*

final case class ProbeRenamed() extends Forbidden {
  def message: String = "renamed"
}

object WebClientSpec extends ZIOSpecDefault {
  def spec = suite("Generated web client")(
    test("matches the server's endpoints") {
      assertTrue(WebClientFiles.check(WebClientFiles.productionDir, GenerateWebClient.production).isEmpty)
    },
    test("probe client matches the probe endpoints and server-encoded fixtures") {
      assertTrue(WebClientFiles.check(WebClientFiles.probeDir, GeneratorProbe.files).isEmpty)
    },
    test("stale client is detected") {
      val result = WebClientFiles.check(WebClientFiles.productionDir, GeneratorProbe.files)
      assertTrue(result.exists(r => r.contains("src/app/api/generated") && r.contains("probe-details-api.ts")))
    },
    test("renamed error is detected") {
      val renamed = GeneratorProbe.operations.map { op =>
        if (op.name == "removeProbe")
          Endpoint(RoutePattern.DELETE / "probe" / ProbeId.path("id"))
            .walletStateEndpoint("Probe")
            .out[Unit](Status.NoContent)
            .errors[ProbeNotFound | ProbeLocked | ProbeRenamed]
            .operation("removeProbe", ApiLevel.Wallet)
        else op
      }
      val files  = WebClientGen.generate(renamed) + ("fixtures.ts" -> ProbeFixtures.text)
      val result = WebClientFiles.check(WebClientFiles.probeDir, files)
      assertTrue(
        result.exists(r => r.contains("errors.ts") && r.contains("src/testing/probe-client")),
        files("errors.ts").contains("| 'ProbeRenamed'"),
        !files("errors.ts").contains("'ProbeOwnedByOther'")
      )
    },
    test("a binary success body generates a URL builder instead of a fetch method") {
      val api = GeneratorProbe.files("probe-details-api.ts")
      assertTrue(
        api.contains("probeBlobUrl(id: ProbeId): string"),
        api.contains("return `/probe/${encodeURIComponent(id)}/blob`;"),
        !api.contains("getProbeBlob(")
      )
    },
    test("a tag with only binary operations needs no HTTP client") {
      val only  = WebClientGen.generate(List(GeneratorProbe.blob.operation("getProbeBlob", ApiLevel.Wallet)))
      val probe = only("probe-details-api.ts")
      assertTrue(!probe.contains("HttpClient"), !probe.contains("ApiCall"), probe.contains("probeBlobUrl"))
    },
    test("duplicate operation names are rejected") {
      val twice = GeneratorProbe.operations ++ GeneratorProbe.operations.take(1)
      assertTrue(scala.util.Try(zio.http.webclient.WebClientGen.generate(twice)).isFailure)
    }
  )
}
