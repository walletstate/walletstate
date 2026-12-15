package online.walletstate.mcp

import online.walletstate.auth.{AccessGrant, AccessTokenResolver, AuthError, AuthMiddleware, TokenService}
import online.walletstate.common.context.{TokenType, WalletContext}
import online.walletstate.common.errors.{Forbidden, InvalidRequest}
import online.walletstate.common.http.{ApiErrors, ErrorBody, RequestId}
import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json
import zio.schema.codec.JsonCodec

/** The request's `Origin` is another host than the one asked: a page of another site is talking to this server. */
final case class ForeignOrigin(origin: String) extends Forbidden {
  def message: String = s"Origin $origin is not allowed"
}

/**
 * `POST /api/mcp`: the Model Context Protocol over Streamable HTTP, stateless, answered with JSON. The caller is the holder of an access token; each
 * tool call runs the real API route in this process as that token's user in its wallet, with a bearer token that lives 60 seconds.
 */
final case class McpRoutes(
    resolver: AccessTokenResolver,
    tokens: TokenService,
    catalog: ToolCatalog,
    api: Routes[Any, Nothing],
    serverVersion: String
) {
  import McpRoutes.*

  val routes: Routes[Any, Nothing] = Routes(
    Method.POST / "api" / "mcp"   -> handler((request: Request) => post(request)),
    Method.GET / "api" / "mcp"    -> handler(notAllowed),
    Method.DELETE / "api" / "mcp" -> handler(notAllowed)
  )

  private val notAllowed: UIO[Response] =
    ZIO.succeed(Response(Status.MethodNotAllowed, Headers(Header.Allow(NonEmptyChunk(Method.POST))), Body.empty))

  private def post(request: Request): UIO[Response] =
    (for {
      _     <- checkOrigin(request)
      grant <- authenticate(request)
      _     <- checkVersion(request)
      body  <- request.body.asString.orElseFail(rpcFailure(JsonRpc.Failure(Json.Null, JsonRpc.InvalidRequest, "The body cannot be read")))
      in    <- ZIO.fromEither(JsonRpc.parse(body)).mapError(rpcFailure)
      out   <- handle(request, grant, in)
    } yield out).merge

  /** An `Origin` that is `null`, does not parse or names another host than the one asked is refused; a request without one is not from a page. */
  private def checkOrigin(request: Request): IO[Response, Unit] =
    request.rawHeader(Header.Origin.name) match {
      case None      => ZIO.unit
      case Some(raw) =>
        Header.Origin.parse(raw) match {
          case Right(Header.Origin.Value(_, host, _)) if sameHost(host, request) => ZIO.unit
          case _                                                                 => ZIO.fail(ApiErrors.response(ForeignOrigin(raw)))
        }
    }

  private def sameHost(origin: String, request: Request): Boolean = {
    val asked = request.header(Header.Host).map(_.hostAddress).orElse(request.url.host)
    asked.exists(_.equalsIgnoreCase(origin))
  }

  private def authenticate(request: Request): IO[Response, AccessGrant] =
    request.header(Header.Authorization).collect { case Header.Authorization.Bearer(secret) => secret.stringValue } match {
      case None         => ZIO.fail(unauthorized(AuthError.NoToken))
      case Some(secret) =>
        resolver.resolve(secret).mapError(e => if (ApiErrors.status(e) == Status.Unauthorized) unauthorized(e) else AuthMiddleware.response(e))
    }

  private def checkVersion(request: Request): IO[Response, Unit] =
    request.rawHeader(VersionHeader) match {
      case Some(v) if !McpProtocol.Versions.contains(v) =>
        ZIO.fail(rpcFailure(JsonRpc.Failure(Json.Null, JsonRpc.InvalidRequest, s"Unsupported protocol version $v")))
      case _ => ZIO.unit
    }

  private def handle(request: Request, grant: AccessGrant, in: JsonRpc.Incoming): UIO[Response] =
    in match {
      case _: JsonRpc.Incoming.Notification | JsonRpc.Incoming.ClientResponse => ZIO.succeed(Response(Status.Accepted, Headers.empty, Body.empty))
      case JsonRpc.Incoming.Request(id, method, params)                       =>
        McpProtocol.classify(method, params) match {
          case McpProtocol.Call.Initialize(version) => ok(JsonRpc.result(id, McpProtocol.initializeResult(version, serverVersion)))
          case McpProtocol.Call.Ping                => ok(JsonRpc.result(id, Json.Obj()))
          case McpProtocol.Call.ListTools        => ok(JsonRpc.result(id, Json.Obj("tools" -> Json.Arr(catalog.visible(grant.scope).map(_.json)*))))
          case McpProtocol.Call.Unknown(m)       => ok(JsonRpc.error(id, JsonRpc.MethodNotFound, s"Method not found: $m"))
          case McpProtocol.Call.Invalid(message) => ok(JsonRpc.error(id, JsonRpc.InvalidParams, message))
          case McpProtocol.Call.CallTool(name, arguments) =>
            catalog.find(name, grant.scope) match {
              case None       => ok(JsonRpc.error(id, JsonRpc.InvalidParams, s"Unknown tool: $name"))
              case Some(tool) => callTool(request, grant, tool, arguments).flatMap(result => ok(JsonRpc.result(id, result)))
            }
        }
    }

  private def callTool(request: Request, grant: AccessGrant, tool: Tool, arguments: Json.Obj): UIO[Json] =
    tool.request(arguments) match {
      case Left(reason) => ZIO.succeed(toolResult(invalidRequest(reason), isError = true))
      case Right(call)  =>
        URL.decode(call.url) match {
          case Left(_)    => ZIO.succeed(toolResult(invalidRequest("The arguments make no valid URL"), isError = true))
          case Right(url) => run(request, grant, tool, call, url)
        }
    }

  private def run(request: Request, grant: AccessGrant, tool: Tool, call: ToolCall, url: URL): UIO[Json] =
    (for {
      now    <- Clock.instant
      bearer <- tokens.encode(WalletContext(grant.user, grant.wallet, TokenType.Mcp, now.plusSeconds(LoopbackSeconds), now))
      internal = Request(
        method = tool.method,
        url = url,
        headers = Headers(
          Header.Authorization.Bearer(bearer.token),
          Header.ContentType(MediaType.application.json),
          Header.Custom(RequestId.HeaderName, s"${RequestId.of(request)}-1")
        ),
        body = call.body.fold(Body.empty)(Body.fromString(_)),
        version = Version.Default,
        remoteAddress = None
      )
      response <- ZIO.scoped(api.runZIO(internal))
      text     <- response.body.asString.orElseSucceed("")
    } yield toolResult(if (text.isEmpty && response.status.isSuccess) "OK" else text, isError = !response.status.isSuccess)) @@
      ZIOAspect.annotated("tool", tool.name)
}

object McpRoutes {
  val VersionHeader   = "MCP-Protocol-Version"
  val LoopbackSeconds = 60L

  private def ok(body: Json): UIO[Response] = ZIO.succeed(Response.json(body.toJson))

  private def rpcFailure(failure: JsonRpc.Failure): Response =
    Response.json(JsonRpc.error(failure.id, failure.code, failure.message).toJson).status(Status.BadRequest)

  private def unauthorized(e: AuthError): Response =
    AuthMiddleware.response(e).addHeader(Header.WWWAuthenticate.Bearer(realm = "walletstate"))

  private def invalidRequest(reason: String): String = {
    val error = InvalidRequest(reason)
    JsonCodec.jsonEncoder(ApiErrors.bodySchema[InvalidRequest]).encodeJson(ErrorBody(ApiErrors.codeOf[InvalidRequest], error.message, error)).toString
  }

  /** A tool result: the text, and for a JSON object also the object itself. */
  def toolResult(text: String, isError: Boolean): Json = {
    val structured = if (isError) None else text.fromJson[Json].toOption.collect { case o: Json.Obj => o }
    Json.Obj(
      Seq[(String, Json)]("content" -> Json.Arr(Json.Obj("type" -> Json.Str("text"), "text" -> Json.Str(text)))) ++
        structured.map("structuredContent" -> _) :+ ("isError" -> Json.Bool(isError))*
    )
  }
}
