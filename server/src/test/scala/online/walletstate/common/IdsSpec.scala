package online.walletstate.common

import online.walletstate.common.config.ConfigSource
import online.walletstate.common.ids.*
import online.walletstate.common.ids.Snowflake.*
import online.walletstate.testkit.TestHttp
import online.walletstate.testkit.probe.*
import zio.*
import zio.http.*
import zio.http.endpoint.openapi.OpenAPIGen
import zio.schema.codec.JsonCodec
import zio.test.*

import scala.compiletime.testing.typeCheckErrors

object IdsSpec extends ZIOSpecDefault {

  private def ids(start: State, times: List[Long]): List[Long] =
    times.scanLeft(start)(step).tail.map(compose(_, 0))

  private def increasing(xs: Seq[Long]): Boolean = xs.zip(xs.tail).forall(_ < _)

  private val t0 = Epoch + 1_000_000L

  def spec = suite("Snowflake ids")(
    test("ids are unique and increasing within one millisecond") {
      val sameMs = ids(initial, List.fill(5)(t0))
      assertTrue(increasing(sameMs), sameMs.map(_ & MaxSequence) == List(0L, 1L, 2L, 3L, 4L))
    },
    test("ids are unique under concurrency and increasing in generation order") {
      for {
        gen        <- Snowflake.make(0)
        concurrent <- ZIO.foreachPar(1 to 200_000)(_ => gen.nextLong).withParallelism(16)
        sequential <- ZIO.foreach(1 to 10_000)(_ => gen.nextLong)
      } yield assertTrue(concurrent.distinct.size == concurrent.size, increasing(sequential))
    } @@ TestAspect.withLiveClock,
    test("clock moving backwards keeps ids increasing") {
      val back = ids(initial, List(t0, t0 + 10, t0 + 3, t0 + 2, t0 + 11))
      assertTrue(increasing(back), back.map(timestampOf(_) - t0) == List(0L, 10L, 10L, 10L, 11L))
    },
    test("sequence overflow moves to the next millisecond") {
      val overflow = ids(State(t0, MaxSequence - 1), List.fill(3)(t0))
      assertTrue(
        increasing(overflow),
        overflow.map(timestampOf(_) - t0) == List(0L, 1L, 1L),
        overflow.map(_ & MaxSequence) == List(MaxSequence, 0L, 1L)
      )
    },
    test("node outside the valid range is rejected") {
      for {
        low  <- Snowflake.make(-1).flip
        high <- Snowflake.make(1024).flip
        ok   <- Snowflake.make(1023).exit
      } yield assertTrue(
        ConfigSource.describe(low).contains("snowflake.node"),
        ConfigSource.describe(high).contains("snowflake.node"),
        ok.isSuccess
      )
    },
    test("ids of different entities cannot be mixed or used as raw numbers") {
      val mixed = typeCheckErrors("ProbeService.get(UserId.fromLong(1L))")
      val raw   = typeCheckErrors("val l: Long = ProbeId.fromLong(1L)")
      assertTrue(mixed.nonEmpty, raw.nonEmpty)
    },
    test("id travels as a string in JSON, OpenAPI and path") {
      val json    = JsonCodec.jsonEncoder(Probe.given_Schema_Probe).encodeJson(Probe(ProbeId.fromLong(42L), "x")).toString
      val openApi = OpenAPIGen.fromEndpoints("probe", "0", ProbeEndpoints.endpoints.map(_.endpoint)).toJson
      for {
        ok  <- TestHttp.run(ProbeEndpoints.routes, Request.get(TestHttp.url("/probe/42")))
        bad <- TestHttp.run(ProbeEndpoints.routes, Request.get(TestHttp.url("/probe/abc")))
      } yield assertTrue(
        json.contains("\"id\":\"42\""),
        ok.str("id").contains("42"),
        openApi.contains("\"name\":\"id\",\"in\":\"path\",\"required\":true,\"schema\":{\"type\":\"string\""),
        bad.status == Status.BadRequest,
        bad.str("error").contains("InvalidRequest"),
        bad.str("details", "reason").contains("MalformedPath")
      )
    }
  ).provide(Snowflake.layer.orDie) @@ TestAspect.withConfigProvider(ConfigSource.providerFor(Map.empty))
}
