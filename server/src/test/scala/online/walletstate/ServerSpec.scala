package online.walletstate

import online.walletstate.system.{HealthCheck, SystemModule, SystemRoutes}
import online.walletstate.common.http.RequestId
import ch.qos.logback.classic.LoggerContext
import ch.qos.logback.classic.encoder.JsonEncoder
import ch.qos.logback.classic.joran.JoranConfigurator
import ch.qos.logback.core.OutputStreamAppender
import online.walletstate.auth.*
import online.walletstate.common.config.ConfigSource
import online.walletstate.common.context.{TokenType, UserContext}
import online.walletstate.common.db.Migrations
import online.walletstate.common.ids.{IdGenerator, Snowflake, UserId}
import online.walletstate.testkit.probe.ProbeModule
import online.walletstate.testkit.{TestHttp, TestPostgres}
import zio.*
import zio.http.*
import zio.test.*

import java.io.PrintWriter
import java.sql.{Connection, SQLException}
import java.util.logging.Logger
import javax.sql.DataSource
import scala.jdk.CollectionConverters.*

object ServerSpec extends ZIOSpecDefault {

  private def app(health: HealthCheck) =
    for {
      gen  <- ZIO.service[IdGenerator]
      auth <- ZIO.service[AuthMiddleware]
    } yield WalletStateServer.app(List(SystemModule(SystemRoutes(health)), ProbeModule(gen)), auth)

  private val healthyCheck =
    for {
      ds   <- ZIO.service[DataSource]
      done <- Ref.make(true)
    } yield HealthCheck(ds, Migrations(ds, done))

  private def call(request: Request) =
    healthyCheck.flatMap(app).flatMap(routes => TestHttp.run(routes, request))

  private val brokenDataSource: DataSource = new DataSource {
    def getConnection: Connection                       = throw new SQLException("database down")
    def getConnection(u: String, p: String): Connection = getConnection
    def getLogWriter: PrintWriter                       = null
    def setLogWriter(out: PrintWriter): Unit            = ()
    def setLoginTimeout(seconds: Int): Unit             = ()
    def getLoginTimeout: Int                            = 0
    def getParentLogger: Logger                         = Logger.getGlobal
    def unwrap[T](iface: Class[T]): T                   = throw new SQLException("no")
    def isWrapperFor(iface: Class[?]): Boolean          = false
  }

  private def logbackRootEncoder(format: Option[String]) = {
    val context = new LoggerContext()
    format.foreach(context.putProperty("LOG_FORMAT", _))
    val configurator = new JoranConfigurator()
    configurator.setContext(context)
    configurator.doConfigure(getClass.getResource("/logback.xml"))
    val appender = context.getLogger("ROOT").iteratorForAppenders().asScala.toList.head
    appender.asInstanceOf[OutputStreamAppender[?]].getEncoder
  }

  private def logText(entries: Chunk[ZTestLogger.LogEntry]): String =
    entries.map(e => s"${e.message()} ${e.annotations} ${e.cause.prettyPrint}").mkString("\n")

  def spec = suite("HTTP wiring")(
    test("malformed body is answered with 400 in the uniform shape") {
      for {
        r <- call(Request.post(TestHttp.url("/probe"), Body.fromString("{not json")))
      } yield assertTrue(
        r.status == Status.BadRequest,
        r.str("error").contains("InvalidRequest"),
        r.str("details", "reason").contains("MalformedBody"),
        r.str("message").nonEmpty
      )
    },
    test("unknown route is answered with RouteNotFound") {
      for {
        r <- call(Request.get(TestHttp.url("/nowhere")))
      } yield assertTrue(
        r.status == Status.NotFound,
        r.str("error").contains("RouteNotFound"),
        r.str("details", "path").contains("/nowhere"),
        r.str("details", "method").contains("GET")
      )
    },
    test("unexpected failure hides internals and is logged with the request id") {
      for {
        r    <- call(Request.get(TestHttp.url("/probe/boom")).addHeader(RequestId.HeaderName, "req-500"))
        logs <- ZTestLogger.logOutput
      } yield assertTrue(
        r.status == Status.InternalServerError,
        r.str("error").contains("InternalError"),
        r.str("requestId").contains("req-500"),
        !r.body.contains("secret internals"),
        logs.exists(e =>
          e.annotations.get("requestId").contains("req-500") && e.cause.prettyPrint.contains("secret internals")
        )
      )
    },
    test("request id is propagated") {
      for {
        r <- call(Request.get(TestHttp.url("/health/live")).addHeader(RequestId.HeaderName, "abc"))
      } yield assertTrue(r.headers.rawHeader(RequestId.HeaderName).contains("abc"))
    },
    test("request id is generated") {
      for {
        r <- call(Request.get(TestHttp.url("/health/live")))
      } yield assertTrue(r.headers.rawHeader(RequestId.HeaderName).exists(_.length >= 32))
    },
    test("logs never contain the token or the request body") {
      for {
        token <- ZIO.serviceWithZIO[TokenService](t =>
          t.expiry(rememberMe = false).flatMap(e => t.encode(UserContext(UserId.fromLong(5L), TokenType.Bearer, e, e)))
        )
        r <- call(
          Request
            .post(TestHttp.url("/probe/echo"), Body.fromString("""{"name":"hunter2-password"}"""))
            .addHeader(Header.Authorization.Bearer(token.token))
        )
        logs <- ZTestLogger.logOutput
        text = logText(logs)
      } yield assertTrue(
        r.status == Status.Ok,
        logs.exists(e => e.message() == "echo handled" && e.annotations.get("userId").contains("5")),
        !text.contains(token.token),
        !text.contains("hunter2")
      )
    },
    test("OpenAPI and Swagger UI are served") {
      for {
        spec    <- call(Request.get(TestHttp.url("/api/docs/openapi.json")))
        swagger <- call(Request.get(TestHttp.url("/api/docs")))
      } yield assertTrue(
        spec.status == Status.Ok,
        spec.str("openapi").exists(_.startsWith("3")),
        swagger.status == Status.Ok,
        swagger.body.toLowerCase.contains("swagger")
      )
    },
    test("errors are documented with own schemas and real-message examples") {
      for {
        spec <- call(Request.get(TestHttp.url("/api/docs/openapi.json")))
        forbidden = spec.at("paths", "/probe/{id}", "delete", "responses", "403", "content", "application/json")
        text      = forbidden.map(_.toString).getOrElse("")
      } yield assertTrue(
        text.contains("#/components/schemas/ProbeLockedError"),
        text.contains("#/components/schemas/ProbeOwnedByOtherError"),
        text.contains("\"ProbeOwnedByOther\""),
        text.contains("Probe belongs to user 118079435134992384"),
        spec.at("components", "schemas", "ProbeOwnedByOtherError").isDefined
      )
    },
    test("healthy server answers live, ready and version") {
      for {
        live    <- call(Request.get(TestHttp.url("/health/live")))
        ready   <- call(Request.get(TestHttp.url("/health/ready")))
        version <- call(Request.get(TestHttp.url("/version")))
      } yield assertTrue(
        live.status == Status.Ok,
        ready.status == Status.Ok,
        version.str("version").exists(v => v.nonEmpty && v != "unknown")
      )
    },
    test("unreachable database makes the server not ready but still live") {
      for {
        done   <- Ref.make(true)
        routes <- app(HealthCheck(brokenDataSource, Migrations(brokenDataSource, done)))
        ready  <- TestHttp.run(routes, Request.get(TestHttp.url("/health/ready")))
        live   <- TestHttp.run(routes, Request.get(TestHttp.url("/health/live")))
      } yield assertTrue(ready.status == Status.ServiceUnavailable, live.status == Status.Ok)
    },
    test("JSON logs when LOG_FORMAT=json") {
      assertTrue(logbackRootEncoder(Some("json")).isInstanceOf[JsonEncoder])
    },
    test("console logs by default") {
      assertTrue(!logbackRootEncoder(None).isInstanceOf[JsonEncoder])
    },
    test("the bound server accepts a full-size icon upload body and refuses a larger one") {
      val echo       = Routes(Method.POST / "echo" -> handler((r: Request) => r.body.asChunk.orDie.map(c => Response.text(c.size.toString))))
      val iconUpload = 4 * ((102400 + 2) / 3) + 512
      def post(port: Int, size: Int) =
        ZClient.batched(Request.post(URL.decode(s"http://localhost:$port/echo").toOption.get, Body.fromString("a" * size)))
      (for {
        port <- Server.install(echo)
        ok   <- post(port, iconUpload)
        size <- ok.body.asString
        big  <- post(port, WalletStateServer.MaxRequestBytes + 1)
      } yield assertTrue(ok.status == Status.Ok, size == iconUpload.toString, big.status == Status.RequestEntityTooLarge))
        .provide(Server.defaultWith(c => WalletStateServer.serverConfig(0)(c)), Client.default)
    }
  ).provide(
    TestPostgres.layer.orDie,
    Snowflake.layer.orDie,
    AuthConfig.layer.orDie,
    TokenService.layer,
    WalletAccess.allowAll,
    AdminAccess.denyAll,
    TokenRevocation.allowAll,
    AuthMiddleware.layer
  ) @@ TestAspect.withConfigProvider(ConfigSource.providerFor(Map("AUTH_TOKEN_SECRET" -> "test-secret"))) @@
    TestAspect.sequential
}
