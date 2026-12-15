package zio.http.webclient

import online.walletstate.auth.AuthError
import online.walletstate.common.http.ApiOperation
import zio.http.codec.{HttpCodec, PathCodec, SegmentCodec, SimpleCodec}
import zio.schema.Schema

// Generates the Angular client in `web/src/app/api/generated/` from the endpoint declarations.
// It lives in `zio.http` because the codec tree it reads is package-private there.
object WebClientGen {

  final case class Param(name: String, tpe: String, optional: Boolean)
  final case class ErrorType(code: String, status: Int, details: String)
  final case class Operation(
      name: String,
      tag: String,
      method: String,
      path: List[Either[String, Param]],
      query: List[Param],
      body: Option[String],
      output: String,
      errors: List[ErrorType],
      binary: Boolean = false
  )

  // Codes the server returns outside the endpoints' declared errors.
  val AuthErrorCodes: List[String] = AuthError.codes

  /** File name → content. */
  def generate(operations: List[ApiOperation]): Map[String, String] = {
    val types = new TsTypes
    val ops   = operations.map(read(_, types))
    val dupes = ops.groupBy(_.name).collect { case (n, l) if l.size > 1 => n }
    require(dupes.isEmpty, s"Operation names must be unique: ${dupes.mkString(", ")}")

    val modelFile  = model(types)
    val errorsFile = errors(ops, types)
    val apiFiles   = ops.groupBy(_.tag).toList.sortBy(_._1).map { case (tag, tagOps) =>
      s"${kebab(tag)}-api.ts" -> api(tag, tagOps, types)
    }
    val index = (List("client", "model", "errors") ++ apiFiles.map(_._1.stripSuffix(".ts")))
      .map(f => s"export * from './$f';")
      .mkString(Header, "\n", "\n")

    Map("client.ts" -> Client, "model.ts" -> modelFile, "errors.ts" -> errorsFile, "index.ts" -> index) ++ apiFiles
  }

  private def read(op: ApiOperation, types: TsTypes): Operation = {
    val ep     = op.endpoint
    val tag    = ep.tags.headOption.getOrElse(sys.error(s"${op.name} has no tag (use walletStateEndpoint)"))
    val input  = atoms(ep.input)
    val output = atoms(ep.output)
    val binary = output.exists { case (c: HttpCodec.Content[?], _) => c.codec.defaultMediaType.binary; case _ => false }
    Operation(
      name = op.name,
      tag = tag,
      method = ep.route.method.toString,
      path = pathOf(ep.route.pathCodec, None, types),
      query = input.collect { case (q: HttpCodec.Query[?], meta) => queryParams(q, meta, types) }.flatten,
      body = input.collectFirst { case (c: HttpCodec.Content[?], _) => types.of(c.codec.defaultSchema) },
      output =
        if (binary) "void"
        else output.collectFirst { case (c: HttpCodec.Content[?], _) => types.of(c.codec.defaultSchema) }.getOrElse("void"),
      errors = alternatives(ep.error).flatMap(errorType(_, types)),
      binary = binary
    )
  }

  private type Meta = List[HttpCodec.Metadata[?]]

  private def atoms(codec: HttpCodec[?, ?], meta: Meta = Nil): List[(HttpCodec.Atom[?, ?], Meta)] = codec match {
    case a: HttpCodec.Atom[?, ?]            => List(a -> meta)
    case HttpCodec.Annotated(c, m)          => atoms(c, m :: meta)
    case HttpCodec.TransformOrFail(c, _, _) => atoms(c, meta)
    case HttpCodec.Combine(l, r, _)         => atoms(l, meta) ++ atoms(r, meta)
    case HttpCodec.Fallback(l, _, _, _)     => atoms(l, meta)
    case HttpCodec.Empty | HttpCodec.Halt   => Nil
  }

  private def alternatives(codec: HttpCodec[?, ?]): List[HttpCodec[?, ?]] = {
    def strip(c: HttpCodec[?, ?]): HttpCodec[?, ?] = c match {
      case HttpCodec.TransformOrFail(inner, _, _) => strip(inner)
      case HttpCodec.Annotated(inner, _)          => strip(inner)
      case other                                  => other
    }
    strip(codec) match {
      case HttpCodec.Fallback(l, r, _, _)   => alternatives(l) ++ alternatives(r)
      case HttpCodec.Halt | HttpCodec.Empty => Nil
      case _                                => List(codec)
    }
  }

  private def errorType(codec: HttpCodec[?, ?], types: TsTypes): Option[ErrorType] = {
    val parts  = atoms(codec)
    val status = parts.collectFirst { case (HttpCodec.Status(SimpleCodec.Specified(s), _), _) => s.code }
    val body   = parts.collectFirst { case (c: HttpCodec.Content[?], _) => c.codec.defaultSchema }
    body.flatMap(envelope).map { case (code, details) => ErrorType(code, status.getOrElse(500), types.of(details)) }
  }

  // `ApiErrors.codec` wraps the error in `{ error, message, details }` named `<Code>Error`.
  private def envelope(schema: Schema[?]): Option[(String, Schema[?])] = schema match {
    case s: Schema.Transform[?, ?, ?]                          => envelope(s.schema)
    case s: Schema.Lazy[?]                                     => envelope(s.schema)
    case r: Schema.Record[?] if r.fields.map(_.name) == Chunk3 =>
      val name = r.id.name
      Some(name.stripSuffix("Error") -> r.fields(2).schema)
    case _ => None
  }
  private val Chunk3 = zio.Chunk("error", "message", "details")

  private def queryParams(q: HttpCodec.Query[?], meta: Meta, types: TsTypes): List[Param] = {
    val optional = q.codec.isOptional || meta.exists(_.isInstanceOf[HttpCodec.Metadata.Optional[?]])
    q.codec.recordFields.toList.map { case (field, _) =>
      field.schema match {
        case o: Schema.Optional[?] => Param(field.name, types.of(o.schema), optional = true)
        case s                     => Param(field.name, types.of(s), optional)
      }
    }
  }

  private def pathOf(codec: PathCodec[?], id: Option[String], types: TsTypes): List[Either[String, Param]] =
    codec match {
      case PathCodec.Annotated(c, annotations) =>
        val brand = annotations.collectFirst {
          case PathCodec.MetaData.Examples(e) if e.size == 1 && IdName.matches(e.keys.head) => types.id(e.keys.head)
        }
        pathOf(c, brand.orElse(id), types)
      case PathCodec.TransformOrFail(c, _, _) => pathOf(c, id, types)
      case PathCodec.Concat(l, r, _)          => pathOf(l, None, types) ++ pathOf(r, None, types)
      case PathCodec.Segment(segment)         =>
        segment match {
          case SegmentCodec.Literal(v) => List(Left(v))
          case SegmentCodec.Empty      => Nil
          case SegmentCodec.Text(n)    => List(Right(Param(n, id.getOrElse("string"), false)))
          case SegmentCodec.UUID(n)    => List(Right(Param(n, "string", false)))
          case SegmentCodec.IntSeg(n)  => List(Right(Param(n, "number", false)))
          case SegmentCodec.LongSeg(n) => List(Right(Param(n, "number", false)))
          case SegmentCodec.BoolSeg(n) => List(Right(Param(n, "boolean", false)))
          case other                   => sys.error(s"Unsupported path segment $other")
        }
      case other => sys.error(s"Unsupported path codec $other")
    }

  // ---------- rendering ----------

  private val Header = "// Generated from the server's endpoint declarations by WebClientGen. Do not edit.\n"

  private val Client: String = Header +
    """|import { HttpParams } from '@angular/common/http';
       |import type { Observable } from 'rxjs';
       |
       |import type { ApiError } from './errors';
       |
       |declare const errorType: unique symbol;
       |
       |/** A call whose failure is an `ApiFailure` carrying one of `E`. */
       |export type ApiCall<T, E extends ApiError = ApiError> = Observable<T> & { readonly [errorType]?: E };
       |
       |export type QueryValue = string | number | boolean | readonly (string | number | boolean)[] | null | undefined;
       |
       |export function queryParams(query: Readonly<Record<string, QueryValue>>): HttpParams {
       |  let params = new HttpParams();
       |  for (const [key, value] of Object.entries(query)) {
       |    if (value === null || value === undefined) continue;
       |    for (const v of Array.isArray(value) ? value : [value]) params = params.append(key, String(v));
       |  }
       |  return params;
       |}
       |""".stripMargin

  private def model(types: TsTypes): String = {
    val ids   = types.ids.map(n => s"export type $n = string & { readonly __brand: '$n' };")
    val decls = types.declared.map(_._2)
    val body  = (ids ++ decls).mkString("\n\n")
    Header + (if (body.isEmpty) "export {};\n" else "\n" + body + "\n")
  }

  private def errors(ops: List[Operation], types: TsTypes): String = {
    val declared     = ops.flatMap(_.errors).distinctBy(_.code).sortBy(_.code)
    val modelImports = declared.map(_.details).filter(types.declaredNames.contains).distinct.sorted
    val envelopes    = declared.map { e =>
      s"""|/** ${e.status} */
          |export interface ${e.code}Error {
          |  readonly error: '${e.code}';
          |  readonly message: string;
          |  readonly details: ${e.details};
          |}""".stripMargin
    }
    val perOp = ops.sortBy(_.name).map { op =>
      val union = (op.errors.map(_.code + "Error") :+ "CommonError").mkString(" | ")
      s"export type ${op.name.capitalize}Error = $union;"
    }
    val allCodes = (declared.map(_.code) ++ AuthErrorCodes ++ List("InvalidRequest", "RouteNotFound")).distinct.sorted :+ "InternalError"
    val imports  =
      if (modelImports.isEmpty) ""
      else s"import type { ${modelImports.mkString(", ")} } from './model';\n\n"

    Header + "\n" + imports +
      s"""|/** 400: the request could not be decoded; `reason` names the decoding failure. */
          |export interface InvalidRequestError {
          |  readonly error: 'InvalidRequest';
          |  readonly message: string;
          |  readonly details: { readonly reason: string };
          |}
          |
          |/** 401 or 403 from authentication and wallet access. */
          |export interface AuthError {
          |  readonly error: ${AuthErrorCodes.map(c => s"'$c'").mkString(" | ")};
          |  readonly message: string;
          |  readonly details: Record<string, never>;
          |}
          |
          |/** 404: no endpoint serves the path. */
          |export interface RouteNotFoundError {
          |  readonly error: 'RouteNotFound';
          |  readonly message: string;
          |  readonly details: { readonly method: string; readonly path: string };
          |}
          |
          |/** 500: unexpected failure. */
          |export interface InternalError {
          |  readonly error: 'InternalError';
          |  readonly message: string;
          |  readonly requestId: string;
          |}
          |
          |export type CommonError = InvalidRequestError | AuthError | RouteNotFoundError | InternalError;
          |""".stripMargin +
      (if (envelopes.isEmpty) "" else "\n" + envelopes.mkString("\n\n") + "\n") +
      "\n/** Every error any endpoint may return. */\n" +
      (declared.map(_.code + "Error") :+ "CommonError").mkString("export type ApiError = ", " | ", ";\n") +
      (if (perOp.isEmpty) "" else "\n" + perOp.mkString("\n") + "\n") +
      "\n/** Every error code the server can return. */\n" +
      allCodes.map(c => s"  | '$c'").mkString("export type ErrorCode =\n", "\n", ";\n")
  }

  private def api(tag: String, ops: List[Operation], types: TsTypes): String = {
    val names       = ops.flatMap(o => o.path.collect { case Right(p) => p.tpe } ++ o.query.map(_.tpe) ++ o.body :+ o.output)
    val modelNames  = (types.ids ++ types.declaredNames).filter(n => names.exists(t => mentions(t, n))).distinct.sorted
    val fetched     = ops.filterNot(_.binary)
    val errorNames  = fetched.map(_.name.capitalize + "Error").sorted
    val usesQuery   = fetched.exists(_.query.nonEmpty)
    val methods     = ops.sortBy(_.name).map(method)
    val modelImport =
      if (modelNames.isEmpty) "" else s"import type { ${modelNames.mkString(", ")} } from './model';\n"
    val clientImport =
      if (fetched.isEmpty) ""
      else if (usesQuery) s"import { queryParams, type ApiCall } from './client';\n"
      else "import type { ApiCall } from './client';\n"
    val errorImport = if (fetched.isEmpty) "" else s"import type { ${errorNames.mkString(", ")} } from './errors';\n"
    val httpImports =
      if (fetched.isEmpty) "import { Injectable } from '@angular/core';\n"
      else "import { HttpClient } from '@angular/common/http';\nimport { Injectable, inject } from '@angular/core';\n"
    val httpField = if (fetched.isEmpty) "" else "  private readonly http = inject(HttpClient);\n\n"

    Header +
      s"""|$httpImports
          |$clientImport$errorImport$modelImport
          |@Injectable({ providedIn: 'root' })
          |export class ${tag}Api {
          |$httpField${methods.mkString("\n\n")}
          |}
          |""".stripMargin
  }

  // An operation whose success body is binary is shown by the browser (`<img src>`), not fetched through the client: it gets a URL builder.
  private def urlBuilder(op: Operation): String = {
    require(op.query.isEmpty && op.body.isEmpty, s"${op.name}: a binary response with a body or query is not supported")
    val params = op.path.collect { case Right(p) => s"${p.name}: ${p.tpe}" }
    val base   = if (op.name.startsWith("get") && op.name.length > 3 && op.name(3).isUpper) op.name.drop(3) else op.name
    val name   = s"${base.head.toLower}${base.tail}Url"
    s"""|  /** The URL of ${op.name}'s response body. */
        |  $name(${params.mkString(", ")}): string {
        |    return ${pathUrl(op)};
        |  }""".stripMargin
  }

  private def pathUrl(op: Operation): String =
    op.path
      .map {
        case Left(literal) => literal
        case Right(p)      => s"$${encodeURIComponent(${p.name})}"
      }
      .mkString("`/", "/", "`")

  private def method(op: Operation): String = if (op.binary) urlBuilder(op) else fetchMethod(op)

  private def fetchMethod(op: Operation): String = {
    val pathParams = op.path.collect { case Right(p) => s"${p.name}: ${p.tpe}" }
    val body       = op.body.map(t => s"body: $t").toList
    val query      =
      if (op.query.isEmpty) Nil
      else {
        val fields   = op.query.map(p => s"readonly ${p.name}${if (p.optional) "?" else ""}: ${p.tpe}")
        val optional = op.query.forall(_.optional)
        List(s"query: { ${fields.mkString("; ")} }${if (optional) " = {}" else ""}")
      }
    val url     = pathUrl(op)
    val options = List(
      op.body.map(_ => "body"),
      if (op.query.nonEmpty) Some("params: queryParams(query)") else None
    ).flatten
    val optionsText = if (options.isEmpty) "" else options.mkString(", { ", ", ", " }")
    s"""|  ${op.name}(${(pathParams ++ body ++ query).mkString(
         ", "
       )}): ApiCall<${op.output}, ${op.name.capitalize}Error> {
        |    return this.http.request<${op.output}>('${op.method}', $url$optionsText);
        |  }""".stripMargin
  }

  // `IdCompanion.path` names its example after the id type.
  private val IdName = "[A-Z][A-Za-z0-9]*Id".r

  private def mentions(tpe: String, name: String): Boolean = s"\\b$name\\b".r.findFirstIn(tpe).isDefined

  private def kebab(s: String): String = s.replaceAll("([a-z0-9])([A-Z])", "$1-$2").toLowerCase
}
