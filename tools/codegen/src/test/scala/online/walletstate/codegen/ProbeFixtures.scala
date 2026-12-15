package online.walletstate.codegen

import online.walletstate.common.errors.AppError
import online.walletstate.common.ids.UserId
import online.walletstate.testkit.probe.{Probe, ProbeId, ProbeLocked, ProbeNotFound, ProbeOwnedByOther}
import zio.json.ast.Json
import zio.schema.codec.JsonCodec
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

// Values encoded by the server's JSON codec; the web type-checks them against the generated probe client.
object ProbeFixtures {
  private def json[A](a: A)(using s: Schema[A]): String = JsonCodec.jsonEncoder(s).encodeJson(a, None).toString

  private def error[E <: AppError](e: E)(using s: Schema[E]): String = {
    val code = e.getClass.getSimpleName
    s"""{"error":"$code","message":${Json.Str(e.message).toString},"details":${json(e)}}"""
  }

  private val id = ProbeId.fromLong(118079435134992384L)

  private val details = ProbeDetails(
    id,
    Some(UserId.fromLong(7L)),
    List("a", "b"),
    Map("x" -> 1),
    ProbeColor.Green,
    ProbeShape.Circle(3),
    ProbeMark.Plain,
    Instant.parse("2026-11-23T10:00:00Z")
  )

  def text: String = {
    given Schema[ProbeNotFound]     = DeriveSchema.gen[ProbeNotFound]
    given Schema[ProbeOwnedByOther] = DeriveSchema.gen[ProbeOwnedByOther]
    given Schema[ProbeLocked]       = DeriveSchema.gen[ProbeLocked]
    s"""|// Generated from server-encoded probe values by WebClientGen. Do not edit.
        |import type { RemoveProbeError, GetProbeDetailsError } from './errors';
        |import type { Probe, ProbeDetails } from './model';
        |
        |type Wire<T> = T extends { readonly __brand: string }
        |  ? string
        |  : T extends readonly (infer U)[]
        |    ? readonly Wire<U>[]
        |    : T extends object
        |      ? { [K in keyof T]: Wire<T[K]> }
        |      : T;
        |
        |export const probe = ${json(Probe(id, "even"))} satisfies Wire<Probe>;
        |
        |export const details = ${json(details)} satisfies Wire<ProbeDetails>;
        |
        |export const detailsWithoutOwner = ${json(
         details.copy(
           owner = None,
           shape = ProbeShape.Square(2),
           color = ProbeColor.Red,
           tags = Nil,
           counts = Map.empty
         )
       )} satisfies Wire<ProbeDetails>;
        |
        |export const notFound = ${error(ProbeNotFound(id))} satisfies Wire<GetProbeDetailsError>;
        |
        |export const ownedByOther = ${error(ProbeOwnedByOther(UserId.fromLong(7L)))} satisfies Wire<RemoveProbeError>;
        |
        |export const locked = ${error(ProbeLocked())} satisfies Wire<RemoveProbeError>;
        |""".stripMargin
  }
}
