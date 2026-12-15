package online.walletstate.mcp

import online.walletstate.{ApiContract, WalletStateServer}
import online.walletstate.common.http.{ApiLevel, RequestId}
import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestHttp, TestPostgres, TestResponse, TestSql}
import online.walletstate.wallets.AccessFixtures.*
import online.walletstate.wallets.UnsortedFixtures as UF
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object McpSpec extends ZIOSpecDefault {

  private def rpc(routes: Routes[Any, Response], secret: Option[String], body: String, headers: Headers = Headers.empty): Task[TestResponse] = {
    val request = Request.post(TestHttp.url("/api/mcp"), Body.fromString(body)).addHeaders(headers)
    TestHttp.run(routes, secret.fold(request)(s => request.addHeader(Header.Authorization.Bearer(s))))
  }

  private def call(routes: Routes[Any, Response], secret: String, id: Int, method: String, params: String = "{}"): Task[TestResponse] =
    rpc(routes, Some(secret), s"""{"jsonrpc":"2.0","id":$id,"method":"$method","params":$params}""")

  private def tool(routes: Routes[Any, Response], secret: String, name: String, arguments: String = "{}"): Task[TestResponse] =
    call(routes, secret, 1, "tools/call", s"""{"name":"$name","arguments":$arguments}""")

  private def toolNames(r: TestResponse): List[String] =
    r.at("result", "tools").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o.get("name").collect { case Json.Str(s) => s } }.flatten
      case _            => Nil
    }

  private def toolOf(r: TestResponse, name: String): Option[Json.Obj] =
    r.at("result", "tools").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj if o.get("name").contains(Json.Str(name)) => o }
      case _            => Nil
    }.headOption

  private def text(r: TestResponse): String =
    r.at("result", "content").collect { case Json.Arr(xs) => xs.toList }.toList.flatten.collectFirst {
      case o: Json.Obj => o.get("text").collect { case Json.Str(s) => s }.getOrElse("")
    }.getOrElse("")

  private def isError(r: TestResponse): Boolean = r.at("result", "isError").contains(Json.Bool(true))

  private def errorCode(r: TestResponse): Option[String] =
    zio.json.DecoderOps(text(r)).fromJson[Json].toOption.collect { case o: Json.Obj => o.get("error").collect { case Json.Str(s) => s } }.flatten

  private def userId(c: TestApp.Caller): Task[String] = c.get("/api/auth/session").map(r => r.str("user", "id").orElse(r.str("id")).getOrElse(r.body))

  /** A wallet with the accounts of `UnsortedFixtures`, a read-write and a read-only token for it. */
  private def setup(username: String = "john") =
    for {
      server    <- TestApp.server()
      (c, w)    <- UF.member(server.app, username)
      readWrite <- create(c, w.wallet, scope = "ReadWrite", name = "rw").map(secretOf)
      readOnly  <- create(c, w.wallet, scope = "Read", name = "ro").map(secretOf)
    } yield (server, c, w, readWrite, readOnly)

  private val Spending =
    (w: UF.World) =>
      s"""{"body":{"datetime":"2026-11-20T09:00:00Z","description":"Coffee","tags":[],"form":{"kind":"Spending","account":"${w.black}","category":"${w.groceries}","asset":"${w.uah}","amount":"810.74"}}}"""

  def spec =
    (suite("MCP endpoint")(
      suite("Protocol")(
        test("Handshake") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- call(
              server.app,
              secret,
              1,
              "initialize",
              """{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"1"}}"""
            )
          } yield assertTrue(
            r.status == Status.Ok,
            r.str("result", "protocolVersion").contains("2025-06-18"),
            r.str("result", "serverInfo", "name").contains("walletstate"),
            r.at("result", "capabilities", "tools").isDefined,
            r.str("result", "instructions").exists(_.contains("double-entry")),
            r.headers.get("mcp-session-id").isEmpty,
            r.headers.get(Header.ContentType).exists(_.mediaType == MediaType.application.json)
          )
        },
        test("An unsupported version is answered with the latest") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- call(server.app, secret, 1, "initialize", """{"protocolVersion":"2024-11-05"}""")
          } yield assertTrue(r.str("result", "protocolVersion").contains("2025-11-25"))
        },
        test("The initialized notification is accepted without a body") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- rpc(server.app, Some(secret), """{"jsonrpc":"2.0","method":"notifications/initialized"}""")
          } yield assertTrue(r.status == Status.Accepted, r.body.isEmpty)
        },
        test("Ping") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- call(server.app, secret, 7, "ping")
          } yield assertTrue(r.status == Status.Ok, r.at("id").contains(Json.Num(7)), r.at("result").contains(Json.Obj()))
        },
        test("Unknown method") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- call(server.app, secret, 1, "resources/list")
          } yield assertTrue(r.at("error", "code").contains(Json.Num(-32601)))
        },
        test("Malformed messages") {
          for {
            (server, _, _, secret, _) <- setup()
            broken                    <- rpc(server.app, Some(secret), "{not json")
            invalid                   <- rpc(server.app, Some(secret), """{"jsonrpc":"2.0","id":1}""")
          } yield assertTrue(
            broken.status == Status.BadRequest,
            broken.at("error", "code").contains(Json.Num(-32700)),
            invalid.at("error", "code").contains(Json.Num(-32600))
          )
        },
        test("GET and DELETE are not allowed") {
          for {
            (server, _, _, _, _) <- setup()
            get                  <- TestHttp.run(server.app, Request.get(TestHttp.url("/api/mcp")))
            del                  <- TestHttp.run(server.app, Request.delete(TestHttp.url("/api/mcp")))
          } yield assertTrue(get.status == Status.MethodNotAllowed, del.status == Status.MethodNotAllowed)
        },
        test("An unsupported protocol version header is refused") {
          for {
            (server, _, _, secret, _) <- setup()
            r <- rpc(server.app, Some(secret), """{"jsonrpc":"2.0","id":1,"method":"ping"}""", Headers(McpRoutes.VersionHeader, "2020-01-01"))
          } yield assertTrue(r.status == Status.BadRequest)
        }
      ),
      suite("Authentication")(
        test("No token") {
          for {
            (server, _, _, _, _) <- setup()
            r                    <- rpc(server.app, None, """{"jsonrpc":"2.0","id":1,"method":"ping"}""")
          } yield assertTrue(
            r.status == Status.Unauthorized,
            r.str("error").contains("NoToken"),
            r.headers.rawHeader("www-authenticate").exists(_.startsWith("Bearer"))
          )
        },
        test("An unknown secret") {
          for {
            (server, _, _, _, _) <- setup()
            r                    <- rpc(server.app, Some("wsat_" + "A" * 43), """{"jsonrpc":"2.0","id":1,"method":"ping"}""")
          } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("InvalidToken"))
        },
        test("A session token is not accepted") {
          for {
            (server, c, _, _, _) <- setup()
            jwt                  <- c.cookie.get.map(_.getOrElse(""))
            r                    <- rpc(server.app, Some(jwt), """{"jsonrpc":"2.0","id":1,"method":"ping"}""")
          } yield assertTrue(jwt.nonEmpty, r.status == Status.Unauthorized, r.str("error").contains("InvalidToken"))
        },
        test("A cookie is not accepted") {
          for {
            (server, c, _, _, _) <- setup()
            jwt                  <- c.cookie.get.map(_.getOrElse(""))
            r                    <- TestHttp.run(
              server.app,
              Request.post(
                TestHttp.url("/api/mcp"),
                Body.fromString("""{"jsonrpc":"2.0","id":1,"method":"ping"}""")
              ).addCookie(Cookie.Request("auth", jwt))
            )
          } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("NoToken"))
        },
        test("Not a REST credential") {
          for {
            (server, _, _, secret, _) <- setup()
            r <- TestHttp.run(server.app, Request.get(TestHttp.url("/api/entries")).addHeader(Header.Authorization.Bearer(secret)))
          } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("InvalidToken"))
        },
        test("Revoking stops the token") {
          for {
            (server, c, _, secret, _) <- setup()
            id                        <- c.get("/api/access-tokens").map(_.json).map {
              case Json.Arr(xs) => xs.toList.collect {
                  case o: Json.Obj if o.get("name").contains(Json.Str("rw")) => o.get("id").collect { case Json.Str(s) => s }.get
                }.head;
              case _ => ""
            }
            before  <- call(server.app, secret, 1, "ping")
            revoked <- c.delete(s"/api/access-tokens/$id")
            after   <- call(server.app, secret, 1, "ping")
          } yield assertTrue(
            before.status == Status.Ok,
            revoked.status == Status.NoContent,
            after.status == Status.Unauthorized,
            after.str("error").contains("InvalidToken")
          )
        },
        test("Expired token") {
          for {
            server <- TestApp.server()
            (c, w) <- UF.member(server.app, "john")
            secret <- create(c, w.wallet, days = Some(30)).map(secretOf)
            _      <- TestClock.adjust(31.days)
            r      <- call(server.app, secret, 1, "ping")
          } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("TokenExpired"))
        },
        test("A member who left") {
          for {
            (server, _, w, secret, _) <- setup()
            _                         <- TestSql.execute(s"DELETE FROM wallet_users WHERE wallet_id = ${w.wallet}")
            r                         <- call(server.app, secret, 1, "ping")
          } yield assertTrue(r.status == Status.Forbidden, r.str("error").contains("NotWalletMember"))
        },
        test("Foreign origin") {
          for {
            (server, c, w, secret, _) <- setup()
            r                         <- rpc(
              server.app,
              Some(secret),
              s"""{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"createSimpleEntry","arguments":${Spending(w)}}}""",
              Headers(Header.Origin.Value("https", "evil.example", None), Header.Host("walletstate.local", 8080))
            )
            entries <- c.get("/api/entries")
          } yield assertTrue(r.status == Status.Forbidden, r.str("error").contains("ForeignOrigin"), entries.at("items").contains(Json.Arr()))
        },
        test("A null or unparsable origin is refused") {
          for {
            (server, _, _, secret, _) <- setup()
            ping = """{"jsonrpc":"2.0","id":1,"method":"ping"}"""
            nul <- rpc(server.app, Some(secret), ping, Headers("Origin", "null") ++ Headers(Header.Host("walletstate.local", 8080)))
            bad <- rpc(server.app, Some(secret), ping, Headers("Origin", "ht!tp://%%") ++ Headers(Header.Host("walletstate.local", 8080)))
          } yield assertTrue(
            nul.status == Status.Forbidden,
            nul.str("error").contains("ForeignOrigin"),
            bad.status == Status.Forbidden,
            bad.str("error").contains("ForeignOrigin")
          )
        },
        test("The same origin is accepted") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- rpc(
              server.app,
              Some(secret),
              """{"jsonrpc":"2.0","id":1,"method":"ping"}""",
              Headers(Header.Origin.Value("http", "walletstate.local", Some(8080)), Header.Host("walletstate.local", 8080))
            )
          } yield assertTrue(r.status == Status.Ok)
        }
      ),
      suite("Tools from the wallet operations")(
        test("Read-write token lists every wallet operation") {
          val expected = ApiContract.endpoints.filter(_.level == ApiLevel.Wallet).map(_.name).toSet - "getIconContent"
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- call(server.app, secret, 1, "tools/list")
            names  = toolNames(r)
            create = toolOf(r, "createEntry")
          } yield assertTrue(
            names.toSet == expected,
            names.size == expected.size,
            !names.contains("signIn"),
            !names.contains("enterWallet"),
            !names.contains("getIconContent"),
            !names.contains("listWallets"),
            create.flatMap(_.get("inputSchema")).exists(_.toString.contains("\"required\":[\"body\"]"))
          )
        },
        test("Read-only token lists only reads") {
          for {
            (server, _, _, _, secret) <- setup()
            r                         <- call(server.app, secret, 1, "tools/list")
            names = toolNames(r)
          } yield assertTrue(
            names.contains("listEntries"),
            !names.contains("createEntry"),
            !names.contains("deleteEntry"),
            toolOf(r, "listEntries").flatMap(_.get("annotations")).exists(_.toString.contains("\"readOnlyHint\":true"))
          )
        },
        test("The schema follows the contract") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- call(server.app, secret, 1, "tools/list")
            schema = toolOf(r, "getEntry").flatMap(_.get("inputSchema")).map(_.toString).getOrElse("")
          } yield assertTrue(schema.contains("\"required\":[\"entryId\"]"), !schema.contains("\"body\""))
        }
      ),
      suite("Calling a tool")(
        test("Reading the ledger") {
          for {
            (server, c, w, secret, _) <- setup()
            _                         <- UF.create(c, "2026-11-20T09:00:00Z", List((w.black, w.uah, "-100"), (w.groceries, w.uah, "100")))
            _                         <- UF.create(c, "2026-11-21T09:00:00Z", List((w.black, w.uah, "-200"), (w.groceries, w.uah, "200")))
            viaApi                    <- c.get("/api/entries?limit=10")
            viaMcp                    <- tool(server.app, secret, "listEntries", """{"limit":10}""")
          } yield assertTrue(
            !isError(viaMcp),
            zio.json.DecoderOps(text(viaMcp)).fromJson[Json] == Right(viaApi.json),
            viaMcp.at("result", "structuredContent") == Some(viaApi.json)
          )
        },
        test("Recording an entry") {
          for {
            (server, c, w, secret, _) <- setup()
            me                        <- userId(c)
            r                         <- tool(server.app, secret, "createSimpleEntry", Spending(w))
            list                      <- c.get("/api/entries")
          } yield assertTrue(
            !isError(r),
            r.at("result", "structuredContent", "kind").contains(Json.Str("Spending")),
            r.at("result", "structuredContent", "updatedBy").contains(Json.Str(me)),
            list.at("items").exists(_.toString.contains("810.74"))
          )
        },
        test("A typed error is a tool error") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- tool(server.app, secret, "getEntry", """{"entryId":"123456"}""")
          } yield assertTrue(r.status == Status.Ok, isError(r), errorCode(r).contains("EntryNotFound"))
        },
        test("Arguments that do not fit are the API's own errors") {
          for {
            (server, _, _, secret, _) <- setup()
            body                      <- tool(server.app, secret, "createSimpleEntry", """{"body":{"datetime":"not a date"}}""")
            missing                   <- tool(server.app, secret, "createSimpleEntry")
            path                      <- tool(server.app, secret, "getEntry")
          } yield assertTrue(
            isError(body),
            errorCode(body).contains("InvalidRequest"),
            isError(missing),
            errorCode(missing).contains("InvalidRequest"),
            isError(path),
            errorCode(path).contains("InvalidRequest")
          )
        },
        test("A 204 is OK") {
          for {
            (server, c, w, secret, _) <- setup()
            created                   <- UF.create(c, "2026-11-20T09:00:00Z", List((w.black, w.uah, "-100"), (w.groceries, w.uah, "100")))
            r     <- tool(server.app, secret, "deleteEntry", s"""{"entryId":"${UF.id(created)}","version":${UF.versionOf(created)}}""")
            after <- c.get(s"/api/entries/${UF.id(created)}")
          } yield assertTrue(!isError(r), text(r) == "OK", after.status == Status.NotFound)
        },
        test("Read-only token cannot write") {
          for {
            (server, c, w, _, secret) <- setup()
            r                         <- tool(
              server.app,
              secret,
              "createEntry",
              s"""{"body":${UF.entryBody("2026-11-20T09:00:00Z", List((w.black, w.uah, "-1"), (w.groceries, w.uah, "1")))}}"""
            )
            entries <- c.get("/api/entries")
          } yield assertTrue(
            r.at("error", "code").contains(Json.Num(-32602)),
            r.str("error", "message").exists(_.contains("createEntry")),
            entries.at("items").contains(Json.Arr())
          )
        },
        test("An unknown tool") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- tool(server.app, secret, "dropEverything")
          } yield assertTrue(r.at("error", "code").contains(Json.Num(-32602)), r.str("error", "message").exists(_.contains("dropEverything")))
        },
        test("Isolation") {
          for {
            server  <- TestApp.server()
            (a, wa) <- UF.member(server.app, "john")
            (b, wb) <- UF.member(server.app, "alice")
            secretA <- create(a, wa.wallet, scope = "ReadWrite").map(secretOf)
            foreign <- UF.create(b, "2026-11-20T09:00:00Z", List((wb.black, wb.uah, "-100"), (wb.groceries, wb.uah, "100")))
            r       <- tool(server.app, secretA, "getEntry", s"""{"entryId":"${UF.id(foreign)}"}""")
          } yield assertTrue(isError(r), errorCode(r).contains("EntryNotFound"))
        },
        test("A token acts only in its own wallet even when the user has another") {
          for {
            (server, c, w, secret, _) <- setup()
            other                     <- c.createWallet("Другий")
            second = other.str("id").get
            mine <- tool(server.app, secret, "getCurrentWallet")
          } yield assertTrue(mine.at("result", "structuredContent", "id").contains(Json.Str(w.wallet)), second != w.wallet)
        },
        test("An unexpected failure is an internal error with the request id") {
          for {
            (server, _, _, secret, _) <- setup()
            broken = Routes(Method.ANY / trailing -> handler((_: Path, _: Request) => ZIO.die(new RuntimeException("boom"))))
            api    = broken.handleErrorRequestCauseZIO(WalletStateServer.internalError) @@ RequestId.middleware
            routes = server.mcp.routes(ApiContract.endpoints, api, "test") @@ RequestId.middleware
            r <- rpc(
              routes,
              Some(secret),
              """{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"listEntries","arguments":{}}}""",
              Headers("X-Request-Id", "outer-id")
            )
            body = zio.json.DecoderOps(text(r)).fromJson[Json].toOption
          } yield assertTrue(
            r.status == Status.Ok,
            isError(r),
            errorCode(r).contains("InternalError"),
            body.exists {
              case o: Json.Obj => o.get("requestId").exists { case Json.Str(id) => id.startsWith("outer-id"); case _ => false }
              case _           => false
            }
          )
        },
        test("A loopback token is no credential for the REST API's user routes") {
          for {
            (server, c, w, _, _) <- setup()
            uid                  <- userId(c)
            now                  <- Clock.instant
            jwt                  <- server.auth.tokens.encode(
              online.walletstate.common.context.WalletContext(
                online.walletstate.common.ids.UserId.parse(uid).toOption.get,
                online.walletstate.common.ids.WalletId.parse(w.wallet).toOption.get,
                online.walletstate.common.context.TokenType.Mcp,
                now.plusSeconds(60),
                now
              )
            )
            me <- TestHttp.run(server.app, Request.get(TestHttp.url("/api/auth/session")).addHeader(Header.Authorization.Bearer(jwt.token)))
          } yield assertTrue(me.status == Status.Unauthorized, me.str("error").contains("InvalidToken"))
        },
        test("A path value of dots is a tool error") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- tool(server.app, secret, "getEntry", """{"entryId":".."}""")
          } yield assertTrue(isError(r), errorCode(r).contains("InvalidRequest"))
        },
        test("Secrets stay out of logs") {
          for {
            (server, _, _, secret, _) <- setup()
            r                         <- tool(server.app, secret, "listAccounts")
            logs                      <- ZTestLogger.logOutput
            leaked = logs.exists(e => s"${e.message()} ${e.annotations} ${e.cause}".contains(secret))
            outer  = logs.exists(e => e.annotations.get("url").contains("/api/mcp"))
            inner  = logs.exists(e =>
              e.annotations.get("url").exists(_.startsWith("/api/accounts")) && e.annotations.get("tool").contains("listAccounts") &&
                e.annotations.get("status_code").exists(_.startsWith("200"))
            )
          } yield assertTrue(!isError(r), !leaked, outer, inner)
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
