package online.walletstate.users

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object UsersSpec extends ZIOSpecDefault {

  private def app(registrationEnabled: Boolean = true) =
    TestApp.routes(registrationEnabled).flatMap(TestApp.caller)

  private val https = Headers(Header.Custom("X-Forwarded-Proto", "https"))

  private def violations(r: TestResponse): List[(String, String)] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(items) =>
        items.toList.collect { case o: Json.Obj =>
          val field = o.get("field").collect { case Json.Str(f) => f }.getOrElse("")
          val kind  = o.get("rule").collect { case r: Json.Obj => r.get("kind").collect { case Json.Str(k) => k } }.flatten.getOrElse("")
          field -> kind
        }
      case _ => Nil
    }

  def spec =
    (suite("Users authentication")(
      test("registering creates the account and signs in") {
        for {
          c <- app()
          r <- c.register("John", displayName = "John")
          cookie = TestApp.setCookie(r)
          session <- c.get("/api/auth/session")
        } yield assertTrue(
          r.status == Status.Created,
          r.str("user", "username").contains("john"),
          r.str("user", "displayName").contains("John"),
          r.at("walletId").exists(_ == zio.json.ast.Json.Null),
          cookie.exists(_.content.nonEmpty),
          session.status == Status.Ok,
          session.str("user", "id") == r.str("user", "id")
        )
      },
      test("username is case-insensitive") {
        for {
          c     <- app()
          _     <- c.register("John")
          again <- c.register("john")
          count <- TestSql.count("users")
        } yield assertTrue(again.status == Status.Conflict, again.str("error").contains("UsernameTaken"), count == 1)
      },
      test("invalid fields are named with the rule they break") {
        for {
          c        <- app()
          username <- c.register("bad name")
          short    <- c.register("ab")
          name     <- c.register("good", displayName = "   ")
          password <- c.register("good", password = "1234567")
          count    <- TestSql.count("users")
        } yield assertTrue(
          username.status == Status.BadRequest,
          username.str("error").contains("ValidationFailed"),
          violations(username) == List("username" -> "pattern"),
          violations(short) == List("username" -> "minLength"),
          short.at("details", "fields").exists(_.toString.contains("\"minLength\":3")),
          violations(name) == List("displayName" -> "required"),
          violations(password) == List("password" -> "minLength"),
          count == 0
        )
      },
      test("every invalid field is reported at once") {
        for {
          c <- app()
          r <- c.post("/api/auth/register", """{"username":"","displayName":"","password":"short"}""")
        } yield assertTrue(
          r.status == Status.BadRequest,
          violations(r) == List("username" -> "required", "displayName" -> "required", "password" -> "minLength")
        )
      },
      test("registration can be closed") {
        for {
          c       <- app(registrationEnabled = false)
          options <- c.get("/api/auth/options")
          r       <- c.register("john")
          count   <- TestSql.count("users")
        } yield assertTrue(
          options.json.toString.contains("\"registrationEnabled\":false"),
          r.status == Status.Forbidden,
          r.str("error").contains("RegistrationClosed"),
          TestApp.setCookie(r).isEmpty,
          count == 0
        )
      },
      test("passwords are never exposed") {
        val password = "shared secret 1"
        for {
          c      <- app()
          a      <- c.register("alice", password)
          b      <- c.register("bob", password)
          hashes <- TestSql.strings("SELECT password_hash FROM user_credentials ORDER BY password_hash")
          logs   <- ZTestLogger.logOutput
          logText = logs.map(e => e.message() + e.annotations.mkString).mkString("\n")
        } yield assertTrue(
          hashes.size == 2,
          hashes.distinct.size == 2,
          hashes.forall(_.startsWith("$argon2id$")),
          !a.body.contains(password) && !b.body.contains(password),
          !hashes.exists(h => a.body.contains(h) || b.body.contains(h)),
          !logText.contains(password)
        )
      },
      test("correct credentials sign in") {
        for {
          c <- app()
          _ <- c.register("john")
          _ <- c.forget
          r <- c.signIn("john")
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("user", "username").contains("john"),
          TestApp.setCookie(r).exists(_.content.nonEmpty)
        )
      },
      test("wrong password or unknown user") {
        for {
          c       <- app()
          _       <- c.register("john")
          _       <- c.forget
          wrong   <- c.signIn("john", "wrong password")
          unknown <- c.signIn("nobody")
        } yield assertTrue(
          wrong.status == Status.Forbidden,
          unknown.status == Status.Forbidden,
          wrong.str("error").contains("InvalidCredentials"),
          unknown.str("error").contains("InvalidCredentials"),
          wrong.str("message") == unknown.str("message"),
          TestApp.setCookie(wrong).isEmpty,
          TestApp.setCookie(unknown).isEmpty
        )
      },
      test("remember-me selects the long lifetime") {
        for {
          c       <- app()
          _       <- c.register("john")
          long    <- c.signIn("john", rememberMe = true)
          short   <- c.signIn("john", rememberMe = false)
          options <- c.get("/api/auth/options")
        } yield assertTrue(
          long.str("expiresAt").contains(TestApp.Now.plusSeconds(30L * 24 * 3600).toString),
          short.str("expiresAt").contains(TestApp.Now.plusSeconds(8L * 3600).toString),
          options.json.toString.contains("\"rememberMeDays\":30")
        )
      },
      test("session of a signed-in user; no session without a token") {
        for {
          c       <- app()
          _       <- c.register("john")
          session <- c.get("/api/auth/session")
          _       <- TestClock.adjust(9.hours)
          expired <- c.get("/api/auth/session")
          _       <- c.forget
          missing <- c.get("/api/auth/session")
        } yield assertTrue(
          session.status == Status.Ok,
          session.at("walletId").exists(_ == zio.json.ast.Json.Null),
          session.str("expiresAt").contains(TestApp.Now.plusSeconds(8L * 3600).toString),
          expired.status == Status.Unauthorized,
          expired.str("error").contains("TokenExpired"),
          missing.status == Status.Unauthorized,
          missing.str("error").contains("NoToken")
        )
      },
      test("sign-out clears the cookie") {
        for {
          c     <- app()
          _     <- c.register("john")
          r     <- c.post("/api/auth/sign-out")
          after <- c.get("/api/auth/session")
        } yield assertTrue(
          r.status == Status.NoContent,
          TestApp.setCookie(r).exists(sc => sc.content.isEmpty && sc.maxAge.contains(java.time.Duration.ZERO)),
          after.status == Status.Unauthorized
        )
      },
      test("cookie is secure behind HTTPS") {
        for {
          c      <- app()
          plain  <- c.register("plain")
          secure <- c.post(
            "/api/auth/register",
            """{"username":"secure","displayName":"S","password":"correct horse"}""",
            https
          )
        } yield assertTrue(
          TestApp.setCookie(plain).exists(sc => !sc.isSecure && sc.isHttpOnly),
          TestApp.setCookie(secure).exists(sc =>
            sc.isSecure && sc.isHttpOnly && sc.sameSite.contains(Cookie.SameSite.Lax) && sc.path.contains(Path.root)
          )
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
