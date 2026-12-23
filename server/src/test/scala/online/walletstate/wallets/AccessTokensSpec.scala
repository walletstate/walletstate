package online.walletstate.wallets

import online.walletstate.auth.{AccessScope, AuthError}
import online.walletstate.common.db.DbConfig
import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestSql}
import online.walletstate.wallets.AccessFixtures.*
import org.flywaydb.core.Flyway
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object AccessTokensSpec extends ZIOSpecDefault {

  private def violations(r: online.walletstate.testkit.TestResponse): List[(String, String)] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(xs) =>
        xs.toList.collect { case o: Json.Obj =>
          val field = o.get("field").collect { case Json.Str(s) => s }.getOrElse("")
          val kind  = o.get("rule").collect { case r: Json.Obj => r.get("kind").collect { case Json.Str(s) => s }.getOrElse("") }.getOrElse("")
          field -> kind
        }
      case _ => Nil
    }

  private def listed(c: TestApp.Caller) =
    c.get("/api/access-tokens").map(_.json).map {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
      case _            => Nil
    }

  private def text(o: Json.Obj, key: String): Option[String] = o.get(key).collect { case Json.Str(s) => s }

  private def target(o: Json.Obj): Option[Json.Obj] = o.get("target").collect { case t: Json.Obj => t }

  private val UpgradeSchema = "upgrade_probe"

  // The released files of the module applied to a schema of their own, up to `version` or all of them.
  private def migrateWallets(version: Option[String]) =
    ZIO.serviceWithZIO[DbConfig] { db =>
      ZIO.attemptBlocking {
        val flyway = Flyway
          .configure()
          .dataSource(db.jdbcUrl, db.user, db.password.stringValue)
          .locations("classpath:db/migration/wallets")
          .schemas(UpgradeSchema)
          .table("schema_history_wallets")
        version.fold(flyway)(flyway.target(_)).load().migrate()
      }.unit
    }.provideLayer(TestPostgres.appConfig)

  private val dropUpgradeSchema = TestSql.execute(s"DROP SCHEMA IF EXISTS $UpgradeSchema CASCADE").orDie

  def spec =
    (suite("Wallet access tokens")(
      suite("Create an access token")(
        test("Creating a token returns its secret once") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet, scope = "ReadWrite", days = Some(90))
            list   <- listed(m.c)
          } yield assertTrue(
            r.status == Status.Created,
            r.str("secret").exists(_.startsWith("wsat_")),
            r.str("token", "expiresAt").contains("2027-02-21T10:00:00Z"),
            r.str("token", "name").contains("Claude Code"),
            r.str("token", "scope").contains("ReadWrite"),
            r.at("token", "secret").isEmpty,
            list.size == 1,
            !list.head.toString.contains(secretOf(r)),
            list.head.get("secret").isEmpty,
            text(list.head, "hint").contains(secretOf(r).takeRight(4)),
            target(list.head).flatMap(text(_, "kind")).contains("Wallet"),
            target(list.head).flatMap(text(_, "walletId")).contains(m.wallet),
            target(list.head).flatMap(text(_, "walletName")).contains("Гаманець john"),
            list.head.get("expired").contains(Json.Bool(false))
          )
        },
        test("The secret is never stored") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet)
            secret = secretOf(r)
            hashes <- TestSql.strings("SELECT encode(secret_hash, 'hex') FROM access_tokens")
            hints  <- TestSql.strings("SELECT hint FROM access_tokens")
            rows   <- TestSql.strings("SELECT row_to_json(t)::text FROM access_tokens t")
          } yield assertTrue(
            hashes == List(sha256Hex(secret)),
            hints == List(secret.takeRight(4)),
            rows.forall(!_.contains(secret))
          )
        },
        test("A token without expiry never expires") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet, days = None)
          } yield assertTrue(r.status == Status.Created, r.at("token", "expiresAt").contains(Json.Null))
        },
        test("Only for a wallet of the caller") {
          for {
            server  <- TestApp.server()
            owner   <- member(server, "john")
            other   <- member(server, "alice")
            foreign <- create(other.c, owner.wallet)
            unknown <- create(other.c, "1234567890")
            count   <- TestSql.count("access_tokens")
          } yield assertTrue(
            foreign.status == Status.NotFound,
            foreign.str("error").contains("AccessTokenWalletNotFound"),
            unknown.status == Status.NotFound,
            unknown.str("error").contains("AccessTokenWalletNotFound"),
            count == 0
          )
        },
        test("Limit of tokens") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            _      <- ZIO.foreachDiscard(1 to 20)(i => create(m.c, m.wallet, name = s"T$i"))
            r      <- create(m.c, m.wallet, name = "T21")
            count  <- TestSql.count("access_tokens")
          } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("AccessTokenLimitReached"), count == 20)
        },
        test("Parallel creates stop at the limit") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            rs     <- ZIO.foreachPar(1 to 25)(i => create(m.c, m.wallet, name = s"T$i"))
            count  <- TestSql.count("access_tokens")
          } yield assertTrue(
            count == 20,
            rs.count(_.status == Status.Created) == 20,
            rs.count(r => r.str("error").contains("AccessTokenLimitReached")) >= 5
          )
        },
        test("The secret is not logged on create") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet)
            logs   <- ZTestLogger.logOutput
            secret = secretOf(r)
          } yield assertTrue(logs.nonEmpty, !logs.exists(e => s"${e.message()} ${e.annotations} ${e.cause}".contains(secret)))
        },
        test("Invalid fields") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            blank  <- create(m.c, m.wallet, name = "  ")
            seven  <- create(m.c, m.wallet, days = Some(7))
            long   <- create(m.c, m.wallet, name = "x" * 65)
            count  <- TestSql.count("access_tokens")
          } yield assertTrue(
            blank.status == Status.BadRequest,
            blank.str("error").contains("ValidationFailed"),
            violations(blank) == List("name" -> "required"),
            seven.status == Status.BadRequest,
            violations(seven) == List("expiresInDays" -> "oneOf"),
            violations(long) == List("name" -> "maxLength"),
            count == 0
          )
        },
        test("The target is a wallet or the global data") {
          for {
            server  <- TestApp.server()
            m       <- member(server, "john")
            _       <- promote("john")
            wallet  <- create(m.c, m.wallet)
            admin   <- createAdmin(m.c)
            unknown <- m.c.post("/api/access-tokens", targetBody("x", """{"kind":"Server"}""", "Read", None))
            nothing <- m.c.post("/api/access-tokens", targetBody("x", """{"kind":"Wallet"}""", "Read", None))
            count   <- TestSql.count("access_tokens")
          } yield assertTrue(
            wallet.str("token", "target", "kind").contains("Wallet"),
            admin.str("token", "target", "kind").contains("Admin"),
            admin.at("token", "target", "walletId").isEmpty,
            unknown.status == Status.BadRequest,
            unknown.str("error").contains("InvalidRequest"),
            nothing.status == Status.BadRequest,
            nothing.str("error").contains("InvalidRequest"),
            count == 2
          )
        },
        test("An administrator creates an admin token") {
          for {
            server <- TestApp.server()
            c      <- administrator(server)
            r      <- createAdmin(c)
            list   <- listed(c)
          } yield assertTrue(
            r.status == Status.Created,
            r.str("secret").exists(_.startsWith("wsat_")),
            r.at("token", "target").contains(Json.Obj("kind" -> Json.Str("Admin"))),
            list.flatMap(target(_)) == List(Json.Obj("kind" -> Json.Str("Admin")))
          )
        },
        test("Only administrators create admin tokens") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- createAdmin(m.c)
            count  <- TestSql.count("access_tokens")
          } yield assertTrue(r.status == Status.Forbidden, r.str("error").contains("AccessTokenAdminRequired"), count == 0)
        },
        test("Limit of tokens of both targets") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            _      <- promote("john")
            _      <- ZIO.foreachDiscard(1 to 10)(i => create(m.c, m.wallet, name = s"W$i"))
            _      <- ZIO.foreachDiscard(1 to 10)(i => createAdmin(m.c, name = s"A$i"))
            wallet <- create(m.c, m.wallet, name = "T21")
            admin  <- createAdmin(m.c, name = "T21")
            count  <- TestSql.count("access_tokens")
          } yield assertTrue(
            wallet.str("error").contains("AccessTokenLimitReached"),
            admin.status == Status.Conflict,
            admin.str("error").contains("AccessTokenLimitReached"),
            count == 20
          )
        },
        test("Another user's tokens do not count towards the limit") {
          for {
            server <- TestApp.server()
            owner  <- member(server, "john")
            other  <- member(server, "alice")
            _      <- ZIO.foreachDiscard(1 to 20)(i => create(owner.c, owner.wallet, name = s"T$i"))
            r      <- create(other.c, other.wallet)
          } yield assertTrue(r.status == Status.Created)
        }
      ),
      suite("List and revoke access tokens")(
        test("A user sees only their own tokens") {
          for {
            server    <- TestApp.server()
            owner     <- member(server, "john")
            code      <- owner.c.post("/api/wallets/current/invites").map(_.str("code").get)
            alice     <- TestApp.caller(server.app)
            _         <- alice.register("alice")
            _         <- alice.post("/api/wallets/join", s"""{"code":"$code"}""")
            _         <- create(owner.c, owner.wallet, name = "Owner token")
            _         <- create(alice, owner.wallet, name = "Alice token")
            ownerList <- listed(owner.c)
            aliceList <- listed(alice)
          } yield assertTrue(
            ownerList.flatMap(text(_, "name")) == List("Owner token"),
            aliceList.flatMap(text(_, "name")) == List("Alice token")
          )
        },
        test("The newest token is first") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            _      <- create(m.c, m.wallet, name = "First")
            _      <- TestClock.adjust(1.minute)
            _      <- create(m.c, m.wallet, name = "Second")
            list   <- listed(m.c)
          } yield assertTrue(list.flatMap(text(_, "name")) == List("Second", "First"))
        },
        test("An expired token is marked") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            _      <- create(m.c, m.wallet, days = Some(30))
            _      <- TestClock.adjust(31.days)
            _      <- m.c.signIn("john")
            list   <- listed(m.c)
          } yield assertTrue(list.headOption.flatMap(_.get("expired")).contains(Json.Bool(true)))
        },
        test("Revoking stops the token") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet)
            id = r.str("token", "id").get
            before  <- server.mcp.resolver.resolveWallet(secretOf(r)).either
            revoked <- m.c.delete(s"/api/access-tokens/$id")
            after   <- server.mcp.resolver.resolveWallet(secretOf(r)).either
            list    <- listed(m.c)
          } yield assertTrue(before.isRight, revoked.status == Status.NoContent, after == Left(AuthError.InvalidToken), list.isEmpty)
        },
        test("Another user's token cannot be revoked") {
          for {
            server <- TestApp.server()
            owner  <- member(server, "john")
            other  <- member(server, "alice")
            r      <- create(owner.c, owner.wallet)
            id = r.str("token", "id").get
            revoked <- other.c.delete(s"/api/access-tokens/$id")
            unknown <- other.c.delete("/api/access-tokens/42")
            still   <- server.mcp.resolver.resolveWallet(secretOf(r)).either
          } yield assertTrue(
            revoked.status == Status.NotFound,
            revoked.str("error").contains("AccessTokenNotFound"),
            unknown.status == Status.NotFound,
            still.isRight
          )
        }
      ),
      suite("Admin tokens")(
        test("Admin tokens after a demotion") {
          for {
            server  <- TestApp.server()
            c       <- administrator(server)
            r       <- createAdmin(c)
            _       <- demote("root")
            list    <- listed(c)
            revoked <- c.delete(s"/api/access-tokens/${r.str("token", "id").get}")
            after   <- listed(c)
          } yield assertTrue(
            list.flatMap(target(_)).flatMap(text(_, "kind")) == List("Admin"),
            revoked.status == Status.NoContent,
            after.isEmpty
          )
        },
        test("An administrator who lost the role") {
          for {
            server <- TestApp.server()
            c      <- administrator(server)
            r      <- createAdmin(c)
            before <- server.mcp.resolver.resolveAdmin(secretOf(r)).either
            _      <- demote("root")
            _      <- TestClock.adjust(2.minutes)
            after  <- server.mcp.resolver.resolveAdmin(secretOf(r)).either
            used   <- TestSql.strings("SELECT extract(epoch FROM last_used_at)::bigint::text FROM access_tokens")
            _      <- promote("root")
            back   <- server.mcp.resolver.resolveAdmin(secretOf(r)).either
          } yield assertTrue(
            before.isRight,
            after == Left(AuthError.AdminRequired),
            used == List(TestApp.Now.getEpochSecond.toString),
            back.isRight
          )
        },
        test("Expired admin token") {
          for {
            server <- TestApp.server()
            c      <- administrator(server)
            r      <- createAdmin(c, days = Some(30))
            _      <- TestClock.adjust(31.days)
            after  <- server.mcp.resolver.resolveAdmin(secretOf(r)).either
          } yield assertTrue(after == Left(AuthError.TokenExpired))
        },
        test("Revoked admin token") {
          for {
            server <- TestApp.server()
            c      <- administrator(server)
            r      <- createAdmin(c, scope = "ReadWrite")
            before <- server.mcp.resolver.resolveAdmin(secretOf(r))
            _      <- c.delete(s"/api/access-tokens/${r.str("token", "id").get}")
            after  <- server.mcp.resolver.resolveAdmin(secretOf(r)).either
          } yield assertTrue(before.scope == AccessScope.ReadWrite, after == Left(AuthError.InvalidToken))
        },
        test("A secret of the other target is unknown and its use is not recorded") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            _      <- promote("john")
            wallet <- create(m.c, m.wallet)
            admin  <- createAdmin(m.c)
            asA    <- server.mcp.resolver.resolveAdmin(secretOf(wallet)).either
            asW    <- server.mcp.resolver.resolveWallet(secretOf(admin)).either
            used   <- TestSql.strings("SELECT count(*)::text FROM access_tokens WHERE last_used_at IS NOT NULL")
          } yield assertTrue(asA == Left(AuthError.InvalidToken), asW == Left(AuthError.InvalidToken), used == List("0"))
        }
      ),
      suite("Upgrade")(
        test("Tokens from before the targets") {
          val secret = "wsat_" + "B" * 43
          (for {
            server <- TestApp.server()
            m      <- member(server, "john")
            userId <- TestSql.strings("SELECT id::text FROM users").map(_.head)
            _      <- dropUpgradeSchema
            _      <- migrateWallets(Some("0.2.0"))
            _      <- TestSql.execute(
              s"""INSERT INTO $UpgradeSchema.wallets (id, name, zone, created_by, created_at)
                 |VALUES (${m.wallet}, 'Старий', 'Europe/Kyiv', $userId, now());
                 |INSERT INTO $UpgradeSchema.access_tokens (id, user_id, wallet_id, name, scope, secret_hash, hint, created_at)
                 |VALUES (501, $userId, ${m.wallet}, 'Old token', 'Read', decode('${sha256Hex(
                  secret
                )}', 'hex'), 'BBBB', '2026-11-01T00:00:00Z')""".stripMargin
            )
            _        <- migrateWallets(None)
            _        <- TestSql.execute(s"INSERT INTO public.access_tokens SELECT * FROM $UpgradeSchema.access_tokens")
            list     <- listed(m.c)
            grant    <- server.mcp.resolver.resolveWallet(secret)
            noWallet <- TestSql.execute(s"UPDATE $UpgradeSchema.access_tokens SET wallet_id = NULL").either
            asAdmin  <- TestSql.execute(s"UPDATE $UpgradeSchema.access_tokens SET target = 'Admin'").either
          } yield assertTrue(
            list.flatMap(text(_, "name")) == List("Old token"),
            list.flatMap(target(_)).flatMap(text(_, "kind")) == List("Wallet"),
            list.flatMap(target(_)).flatMap(text(_, "walletId")) == List(m.wallet),
            grant.wallet == walletId(m.wallet),
            noWallet.isLeft,
            asAdmin.isLeft
          )).ensuring(dropUpgradeSchema)
        }
      ),
      suite("Token verification")(
        test("An unknown secret is invalid") {
          for {
            server  <- TestApp.server()
            unknown <- server.mcp.resolver.resolveWallet("wsat_" + "A" * 43).either
            garbage <- server.mcp.resolver.resolveWallet("not a token").either
          } yield assertTrue(unknown == Left(AuthError.InvalidToken), garbage == Left(AuthError.InvalidToken))
        },
        test("A valid secret acts as its user in its wallet with its scope") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet, scope = "Read")
            grant  <- server.mcp.resolver.resolveWallet(secretOf(r))
          } yield assertTrue(grant.wallet == walletId(m.wallet), grant.scope == AccessScope.Read)
        },
        test("Expired token") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet, days = Some(30))
            _      <- TestClock.adjust(29.days)
            before <- server.mcp.resolver.resolveWallet(secretOf(r)).either
            _      <- TestClock.adjust(2.days)
            after  <- server.mcp.resolver.resolveWallet(secretOf(r)).either
          } yield assertTrue(before.isRight, after == Left(AuthError.TokenExpired))
        },
        test("A member who left") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet)
            _      <- TestSql.execute(s"DELETE FROM wallet_users WHERE wallet_id = ${m.wallet}")
            after  <- server.mcp.resolver.resolveWallet(secretOf(r)).either
          } yield assertTrue(after == Left(AuthError.NotWalletMember))
        },
        test("Last use is recorded at most once a minute") {
          def lastUsed(m: Member) = listed(m.c).map(_.head).map(text(_, "lastUsedAt"))
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet)
            never  <- lastUsed(m)
            _      <- server.mcp.resolver.resolveWallet(secretOf(r))
            first  <- lastUsed(m)
            _      <- TestClock.adjust(30.seconds)
            _      <- server.mcp.resolver.resolveWallet(secretOf(r))
            within <- lastUsed(m)
            _      <- TestClock.adjust(31.seconds)
            _      <- server.mcp.resolver.resolveWallet(secretOf(r))
            later  <- lastUsed(m)
          } yield assertTrue(
            never.isEmpty,
            first.contains("2026-11-23T10:00:00Z"),
            within.contains("2026-11-23T10:00:00Z"),
            later.contains("2026-11-23T10:01:01Z")
          )
        },
        test("Changing the password does not revoke a token") {
          for {
            server <- TestApp.server()
            m      <- member(server, "john")
            r      <- create(m.c, m.wallet)
            _      <- TestClock.adjust(5.seconds)
            change <- m.c.post("/api/users/me/password", """{"currentPassword":"correct horse","newPassword":"another battery staple"}""")
            after  <- server.mcp.resolver.resolveWallet(secretOf(r)).either
          } yield assertTrue(change.status == Status.NoContent, after.isRight)
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
