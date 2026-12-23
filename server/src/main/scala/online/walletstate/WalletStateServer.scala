package online.walletstate

import online.walletstate.admin.AdminModule
import online.walletstate.auth.AuthMiddleware
import online.walletstate.common.db.{Migrations, RoleCheck, WalletStateQuill}
import online.walletstate.common.context.{UserContext, WalletContext}
import online.walletstate.common.errors.RouteNotFound
import online.walletstate.common.http.{ApiErrors, ApiOperation, HttpConfig, RequestId, RequestLogging}
import online.walletstate.common.WalletStateModule
import online.walletstate.dashboards.DashboardsModule
import online.walletstate.icons.IconsModule
import online.walletstate.imports.ImportsModule
import online.walletstate.imports.http.ImportsEndpoints
import online.walletstate.marketdata.MarketDataModule
import online.walletstate.mcp.McpModule
import online.walletstate.system.{BuildVersion, SystemModule}
import online.walletstate.users.UsersModule
import online.walletstate.wallets.WalletsModule
import zio.*
import zio.http.*
import zio.http.codec.PathCodec
import zio.http.endpoint.openapi.{OpenAPI, OpenAPIGen, SwaggerUI}
import zio.schema.codec.JsonCodec
import zio.schema.{DeriveSchema, Schema}

final case class InternalErrorBody(error: String, message: String, requestId: String)

object InternalErrorBody {
  given Schema[InternalErrorBody] = DeriveSchema.gen[InternalErrorBody]
}

final case class WalletStateServer(
    config: HttpConfig,
    migrations: Migrations,
    auth: AuthMiddleware,
    system: SystemModule,
    users: UsersModule,
    icons: IconsModule,
    wallets: WalletsModule,
    imports: ImportsModule,
    dashboards: DashboardsModule,
    marketData: MarketDataModule,
    admin: AdminModule,
    mcp: McpModule
) {

  /** Bounded contexts in dependency order: migrations run in this order. */
  val modules: List[WalletStateModule] = List(system, users, icons, wallets, imports, dashboards, marketData, admin)

  val endpoints: List[ApiOperation] = WalletStateServer.endpoints(modules)
  val app: Routes[Any, Nothing]     = WalletStateServer.withMcp(modules, auth, mcp)

  val start: ZIO[WalletStateQuill, Throwable, Nothing] =
    for {
      _      <- RoleCheck.verify
      _      <- migrations.migrate(modules.flatMap(_.migrations))
      _      <- ZIO.foreachDiscard(modules)(_.afterMigrations)
      _      <- ZIO.logInfo(s"WalletState ${BuildVersion.value} listening on port ${config.port}")
      server <- Server.serve(app).provide(Server.defaultWith(WalletStateServer.serverConfig(config.port)))
    } yield server
}

object WalletStateServer {
  val Title = "WalletState API"

  def openApi(operations: List[ApiOperation], version: String = BuildVersion.value): OpenAPI =
    OpenAPIGen.fromEndpoints(Title, version, operations.map(_.endpoint))

  val layer = ZLayer.fromFunction(WalletStateServer.apply)

  /**
   * Request bodies are aggregated up to this size: a 100 KiB icon is about 137 KiB as base64 in JSON, and a mapper preview carries a sample of up to
   * 1 MiB, which JSON escaping can double.
   */
  val MaxRequestBytes: Int = 3 * 1024 * 1024

  def serverConfig(port: Int)(base: Server.Config): Server.Config =
    base.port(port).disableRequestStreaming(MaxRequestBytes)

  def endpoints(modules: List[WalletStateModule]): List[ApiOperation] = modules.flatMap(_.routes).flatMap(_.endpoints)

  /** The API plus `POST /api/mcp` and `POST /api/admin/mcp`, which are outside the contract and call the API's own routes for every tool. */
  def withMcp(modules: List[WalletStateModule], auth: AuthMiddleware, mcp: McpModule): Routes[Any, Nothing] = {
    val api   = app(modules, auth)
    val tools = mcp.routes(endpoints(modules), api, BuildVersion.value)
    (tools.handleErrorRequestCauseZIO(internalError) @@ RequestLogging.middleware(Nil) @@ RequestId.middleware) ++ api
  }

  /** All module routes behind their auth level, with OpenAPI docs, not-found and error handling. */
  def app(modules: List[WalletStateModule], auth: AuthMiddleware): Routes[Any, Nothing] = {
    val routes = modules.flatMap(_.routes)
    val spec   = openApi(endpoints(modules))

    val public  = routes.map(_.publicRoutes).foldLeft(Routes.empty: Routes[Any, Response])(_ ++ _)
    val user    = routes.map(_.userRoutes).foldLeft(Routes.empty: Routes[UserContext, Response])(_ ++ _)
    val admin   = routes.map(_.adminRoutes).foldLeft(Routes.empty: Routes[UserContext, Response])(_ ++ _)
    val wallet  = routes.map(_.walletRoutes).foldLeft(Routes.empty: Routes[WalletContext, Response])(_ ++ _)
    val docs    = Routes(Method.GET / "api" / "docs" / "openapi.json" -> handler(Response.json(spec.toJson)))
    val swagger = SwaggerUI.routes(PathCodec.empty / "api" / "docs", spec)

    val all = public ++ (annotateUser(user) @@ auth.user) ++ (annotateUser(admin) @@ auth.admin) ++ (annotateWallet(wallet) @@ auth.wallet) ++
      docs ++ swagger ++ notFound

    all.handleErrorRequestCauseZIO(internalError) @@ RequestLogging.middleware(List(ImportsEndpoints.HookPath)) @@ RequestId.middleware
  }

  private val notFound: Routes[Any, Response] =
    Routes(Method.ANY / trailing -> handler { (_: Path, request: Request) =>
      ApiErrors.response(RouteNotFound(request.method.toString, request.path.toString))
    })

  private[walletstate] def internalError(request: Request, cause: Cause[Response]): UIO[Response] =
    cause.failureOption match {
      case Some(response) => ZIO.succeed(response)
      case None           =>
        val id   = RequestId.of(request)
        val body =
          InternalErrorBody("InternalError", "Something went wrong. Quote the request id when reporting it.", id)
        ZIO.logErrorCause("Unhandled failure", cause).as(json(
          Status.InternalServerError,
          JsonCodec.jsonEncoder(summon[Schema[InternalErrorBody]]).encodeJson(body).toString
        ))
    }

  private def json(status: Status, body: String): Response = Response.json(body).status(status)

  private def annotateUser(routes: Routes[UserContext, Response]): Routes[UserContext, Response] =
    routes.transform { h =>
      Handler.fromFunctionZIO[Request] { request =>
        ZIO.serviceWithZIO[UserContext](c =>
          ZIO.logAnnotate("userId", c.user.toLong.toString)(ZIO.scoped[UserContext](h(request)))
        )
      }
    }

  private def annotateWallet(routes: Routes[WalletContext, Response]): Routes[WalletContext, Response] =
    routes.transform { h =>
      Handler.fromFunctionZIO[Request] { request =>
        ZIO.serviceWithZIO[WalletContext] { c =>
          ZIO.logAnnotate(
            LogAnnotation("userId", c.user.toLong.toString),
            LogAnnotation("walletId", c.wallet.toLong.toString)
          )(ZIO.scoped[WalletContext](h(request)))
        }
      }
    }
}
