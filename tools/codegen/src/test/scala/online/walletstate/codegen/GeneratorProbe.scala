package online.walletstate.codegen

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiLevel
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints.*
import online.walletstate.common.ids.UserId
import online.walletstate.testkit.probe.{ProbeEndpoints, ProbeId, ProbeNotFound}
import zio.*
import zio.http.*
import zio.http.codec.{HttpCodec, StatusCodec}
import zio.http.endpoint.Endpoint
import zio.schema.{DeriveSchema, Schema}
import zio.http.webclient.WebClientGen

enum ProbeColor {
  case Red, Green
}
object ProbeColor {
  given Schema[ProbeColor] = DeriveSchema.gen[ProbeColor]
}

sealed trait ProbeShape
object ProbeShape {
  final case class Circle(radius: Int) extends ProbeShape
  final case class Square(side: Int)   extends ProbeShape
  given Schema[ProbeShape] = DeriveSchema.gen[ProbeShape]
}

@zio.schema.annotation.discriminatorName("kind")
sealed trait ProbeMark
object ProbeMark {
  case object Plain                        extends ProbeMark
  final case class Labelled(label: String) extends ProbeMark
  given Schema[ProbeMark] = DeriveSchema.gen[ProbeMark]
}

final case class ProbeDetails(
    id: ProbeId,
    owner: Option[UserId],
    tags: List[String],
    counts: Map[String, Int],
    color: ProbeColor,
    shape: ProbeShape,
    mark: ProbeMark,
    created: java.time.Instant
)
object ProbeDetails {
  given Schema[ProbeDetails] = DeriveSchema.gen[ProbeDetails]
}

// The server's probe endpoints plus one that uses every type shape the generator maps.
object GeneratorProbe {
  val details =
    Endpoint(RoutePattern.GET / "probe" / ProbeId.path("id") / "details")
      .walletStateEndpoint("ProbeDetails")
      .query(HttpCodec.query[Int]("limit").optional)
      .query(HttpCodec.query[Chunk[String]]("tag"))
      .out[ProbeDetails]
      .errors[ProbeNotFound]

  // A binary success body: the client gets a URL builder, not a fetch method.
  val blob =
    Endpoint(RoutePattern.GET / "probe" / ProbeId.path("id") / "blob")
      .walletStateEndpoint("ProbeDetails")
      .outCodec(HttpCodec.content[Chunk[Byte]](MediaType.application.`octet-stream`) ++ StatusCodec.Ok)
      .errors[ProbeNotFound]

  val operations = ProbeEndpoints.endpoints :+ details.operation("getProbeDetails", ApiLevel.Wallet) :+
    blob.operation("getProbeBlob", ApiLevel.Wallet)

  def files: Map[String, String] =
    WebClientGen.generate(operations) + ("fixtures.ts" -> ProbeFixtures.text)
}

// `sbt "codegen/Test/runMain online.walletstate.codegen.UpdateProbeClient"` (part of `sbt updateContract`).
object UpdateProbeClient {
  def main(args: Array[String]): Unit =
    println(WebClientFiles.write(WebClientFiles.probeDir, GeneratorProbe.files))
}
