package online.walletstate.mcp

import online.walletstate.auth.AccessScope
import online.walletstate.common.http.{ApiLevel, ApiOperation, EndpointDocs}
import zio.http.Method
import zio.http.endpoint.openapi.OpenAPIGen
import zio.json.*
import zio.json.ast.Json

import java.net.URLEncoder
import java.nio.charset.StandardCharsets

/** What a tool call becomes: the path with its query string, and the JSON body. */
final case class ToolCall(url: String, body: Option[String])

/** A query parameter of a tool; a list is sent as the parameter repeated. */
final case class QueryParam(name: String, isList: Boolean)

/** One API operation as an MCP tool: what `tools/list` shows and how a call is turned back into a request. */
final case class Tool(
    name: String,
    title: String,
    description: String,
    inputSchema: Json.Obj,
    readOnly: Boolean,
    method: Method,
    path: String,
    pathParams: List[String],
    queryParams: List[QueryParam],
    hasBody: Boolean
) {

  def annotations: Json.Obj =
    Json.Obj(
      Seq(
        Some("title"                             -> Json.Str(title)),
        Some("readOnlyHint"                      -> Json.Bool(readOnly)),
        Option.when(!readOnly)("destructiveHint" -> Json.Bool(method == Method.DELETE)),
        Some("idempotentHint"                    -> Json.Bool(Set[Method](Method.GET, Method.PUT, Method.DELETE).contains(method))),
        Some("openWorldHint"                     -> Json.Bool(false))
      ).flatten*
    )

  def json: Json =
    Json.Obj(
      "name"        -> Json.Str(name),
      "title"       -> Json.Str(title),
      "description" -> Json.Str(description),
      "inputSchema" -> inputSchema,
      "annotations" -> annotations
    )

  /** The request the arguments ask for, or why they cannot make one. */
  def request(arguments: Json.Obj): Either[String, ToolCall] = {
    def segment(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20")

    def scalar(v: Json): Option[String] = v match {
      case Json.Str(s)  => Some(s)
      case Json.Num(n)  => Some(n.toPlainString)
      case Json.Bool(b) => Some(b.toString)
      case _            => None
    }

    val path = pathParams.foldLeft[Either[String, String]](Right(this.path)) { (acc, param) =>
      acc.flatMap { p =>
        arguments.get(param).flatMap(scalar) match {
          case Some(v) if v == "." || v == ".." => Left(s"InvalidPathParameter:$param")
          case Some(v) if v.nonEmpty            => Right(p.replace(s"{$param}", segment(v)))
          case _                                => Left(s"MissingPathParameter:$param")
        }
      }
    }

    val query = queryParams.flatMap { q =>
      arguments.get(q.name) match {
        case Some(Json.Arr(items)) => items.toList.flatMap(scalar).map(v => s"${segment(q.name)}=${segment(v)}")
        case Some(other)           => scalar(other).map(v => s"${segment(q.name)}=${segment(v)}").toList
        case None                  => Nil
      }
    }

    path.map { p =>
      val url  = if (query.isEmpty) p else p + "?" + query.mkString("&")
      val body = Option.when(hasBody)(arguments.get("body")).flatten.map(_.toJson)
      ToolCall(url, body)
    }
  }
}

/** The tools of the operations of one level, built once from the endpoint declarations. */
final case class ToolCatalog(tools: List[Tool]) {
  private val byName = tools.map(t => t.name -> t).toMap

  /** A read-only token sees only the tools that read. */
  def visible(scope: AccessScope): List[Tool] = scope match {
    case AccessScope.ReadWrite => tools
    case AccessScope.Read      => tools.filter(_.readOnly)
  }

  def find(name: String, scope: AccessScope): Option[Tool] = byName.get(name).filter(t => scope == AccessScope.ReadWrite || t.readOnly)
}

object ToolCatalog {

  def build(operations: List[ApiOperation], level: ApiLevel = ApiLevel.Wallet): ToolCatalog =
    ToolCatalog(operations.filter(op => op.level == level && op.tool).flatMap(tool))

  private def obj(json: Json, keys: String*): Option[Json] =
    keys.foldLeft(Option(json)) {
      case (Some(o: Json.Obj), key) => o.get(key)
      case _                        => None
    }

  private def str(json: Json, keys: String*): Option[String] = obj(json, keys*).collect { case Json.Str(s) => s }

  private def tool(op: ApiOperation): Option[Tool] = {
    val spec = OpenAPIGen.fromEndpoints("walletstate", "tool", List(op.endpoint)).toJson.fromJson[Json].toOption.getOrElse(Json.Obj())
    for {
      paths        <- obj(spec, "paths").collect { case o: Json.Obj => o }
      (path, item) <- paths.fields.headOption
      method = op.endpoint.route.method
      operation <- obj(item, method.name.toLowerCase)
      if returnsJson(operation)
    } yield {
      val parameters           = obj(operation, "parameters").collect { case Json.Arr(xs) => xs.toList }.getOrElse(Nil)
      def named(where: String) = parameters.filter(p => str(p, "in").contains(where)).flatMap(p => str(p, "name").map(_ -> p))
      val pathParams           = named("path")
      val queryParams          = named("query").sortBy(_._1)
      val body                 = obj(operation, "requestBody", "content", "application/json", "schema")
      val bodyNeeded           = obj(operation, "requestBody", "required").contains(Json.Bool(true))

      def property(p: Json): Json = {
        val schema      = obj(p, "schema").getOrElse(Json.Obj())
        val description = str(p, "description").map(d => Json.Obj("description" -> Json.Str(d)))
        description.fold(schema)(d => schema match { case s: Json.Obj => Json.Obj(s.fields ++ d.fields*); case other => other })
      }

      val properties = (pathParams ++ queryParams).map((n, p) => n -> property(p)) ++ body.map("body" -> _)
      val required   = pathParams.map(_._1) ++ queryParams.collect { case (n, p) if obj(p, "required").contains(Json.Bool(true)) => n } ++
        Option.when(body.isDefined && bodyNeeded)("body")

      val schemas = obj(spec, "components", "schemas").collect { case o: Json.Obj => o.fields.toMap }.getOrElse(Map.empty)
      val shown   = Json.Obj(properties*)
      val defs    = reachable(shown, schemas)
      val input   = Json.Obj(
        Seq[(String, Json)](
          "type"       -> Json.Str("object"),
          "properties" -> shown
        ) ++ Option.when(required.nonEmpty)("required" -> Json.Arr(required.map(Json.Str(_))*)) ++
          Option.when(defs.nonEmpty)("$defs" -> Json.Obj(defs*))*
      )

      val summary = EndpointDocs.summaryOf(op.endpoint).orElse(str(operation, "summary")).getOrElse(op.name)
      val details = EndpointDocs.descriptionOf(op.endpoint)
      Tool(
        name = op.name,
        title = summary,
        description = (summary :: details.toList).mkString("\n\n"),
        inputSchema = refs(input),
        readOnly = op.readOnly,
        method = method,
        path = path,
        pathParams = pathParams.map(_._1),
        queryParams = queryParams.map((n, p) => QueryParam(n, obj(p, "schema", "type").contains(Json.Str("array")))),
        hasBody = body.isDefined
      )
    }
  }

  /** Whether the success response is JSON, or has no content at all (a `204`): an image or a file is not a tool. */
  private def returnsJson(operation: Json): Boolean =
    obj(operation, "responses").collect { case o: Json.Obj => o }.toList.flatMap(_.fields).collect {
      case (status, response) if status.startsWith("2") => response
    }.forall { response =>
      obj(response, "content") match {
        case Some(content: Json.Obj) => content.fields.isEmpty || content.fields.exists(_._1.contains("json"))
        case _                       => true
      }
    }

  private val RefPrefix = "#/components/schemas/"

  /**
   * The component schemas the given schema refers to, directly or through each other: the error bodies of the response are not part of a tool's
   * input.
   */
  private def reachable(from: Json, schemas: Map[String, Json]): List[(String, Json)] = {
    def refsIn(json: Json): Set[String] = json match {
      case Json.Obj(fields) =>
        fields.toList.flatMap {
          case ("$ref", Json.Str(r)) if r.startsWith(RefPrefix) => Set(r.stripPrefix(RefPrefix))
          case (_, v)                                           => refsIn(v)
        }.toSet
      case Json.Arr(items) => items.flatMap(refsIn).toSet
      case _               => Set.empty
    }
    @scala.annotation.tailrec
    def loop(seen: Set[String], todo: Set[String]): Set[String] =
      if (todo.isEmpty) seen
      else {
        val next = todo.flatMap(n => schemas.get(n).map(refsIn).getOrElse(Set.empty)) -- seen -- todo
        loop(seen ++ todo, next)
      }
    val names = loop(Set.empty, refsIn(from))
    schemas.toList.filter((n, _) => names.contains(n)).sortBy(_._1)
  }

  /** The contract's `#/components/schemas/X` references point into `$defs` of the tool's own schema. */
  private def refs(schema: Json.Obj): Json.Obj =
    schema.toJson.replace("#/components/schemas/", "#/$defs/").fromJson[Json.Obj].getOrElse(schema)
}
