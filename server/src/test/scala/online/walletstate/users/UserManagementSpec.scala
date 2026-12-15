package online.walletstate.users

import online.walletstate.common.config.ConfigSource
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{IdGenerator, Snowflake, UserId}
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import online.walletstate.users.api.{LastAdmin, Password, UserRole}
import online.walletstate.auth.TokenService
import online.walletstate.common.context.{TokenType, UserContext}
import online.walletstate.users.domain.{InvalidCredentials, PasswordChange, SignIn}
import online.walletstate.users.service.{AdminBootstrap, BootstrapAdmin, PasswordHasher, UserAdministrationLive, UsersConfig, UsersServiceLive}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object UserManagementSpec extends ZIOSpecDefault {

  private val Pass = "correct horse"

  private val routes = TestApp.routes()

  private def caller = routes.flatMap(TestApp.caller)

  private def callers = routes.flatMap(r => TestApp.caller(r) <*> TestApp.caller(r))

  private def promote(username: String) = TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")

  private def role(username: String) = TestSql.strings(s"SELECT role FROM users WHERE username = '$username'").map(_.headOption)

  private def idOf(r: TestResponse): String = r.str("user", "id").getOrElse("")

  private def profile(username: String, displayName: String) = s"""{"username":"$username","displayName":"$displayName"}"""

  private def password(current: String, next: String) = s"""{"currentPassword":"$current","newPassword":"$next"}"""

  private def fields(r: TestResponse): List[String] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(items) => items.toList.collect { case o: Json.Obj => o.get("field").collect { case Json.Str(f) => f }.getOrElse("") }
      case _               => Nil
    }

  private def twoSecondsLater = TestClock.adjust(2.seconds)

  /** The live hasher that runs `after` once a verification has succeeded: the concurrent request lands while argon2 runs. */
  private def hookedHasher(after: UIO[Unit]) =
    hasher.map(live =>
      new PasswordHasher {
        def hash(password: Password): UIO[String]                  = live.hash(password)
        def verify(hash: String, password: Password): UIO[Boolean] = live.verify(hash, password).tap(ok => after.when(ok))
        def verifyDummy(password: Password): UIO[Unit]             = live.verifyDummy(password)
      }
    )

  private def usersWith(h: PasswordHasher) =
    for {
      quill <- ZIO.service[WalletStateQuill]
      ids   <- ZIO.service[IdGenerator]
    } yield UsersServiceLive(quill, ids, h, TokenService.Live(TestApp.authConfig), TestApp.usersConfig(true), TestApp.authConfig)

  private val hasher = PasswordHasher.make(TestApp.usersConfig(true))

  private def bootstrapWith(username: String, hash: String) =
    for {
      quill <- ZIO.service[WalletStateQuill]
      ids   <- ZIO.service[IdGenerator]
      _     <- AdminBootstrap(
        quill,
        ids,
        TestApp.usersConfig(true, Some(BootstrapAdmin(online.walletstate.users.api.Username.from(username).get, hash)))
      ).run
    } yield ()

  private def load(env: Map[String, String]) = ZIO.config(UsersConfig.config).withConfigProvider(ConfigSource.providerFor(env))

  def spec =
    (suite("User management")(
      suite("Update own profile")(
        test("Changing the display name") {
          for {
            c       <- caller
            _       <- c.register("john")
            r       <- c.put("/api/users/me", profile("john", "John Doe"))
            session <- c.get("/api/auth/session")
          } yield assertTrue(
            r.status == Status.Ok,
            r.str("displayName").contains("John Doe"),
            session.str("user", "displayName").contains("John Doe")
          )
        },
        test("Changing the username") {
          for {
            c     <- caller
            _     <- c.register("john")
            r     <- c.put("/api/users/me", profile("John.D", "John"))
            _     <- c.forget
            oldIn <- c.signIn("john")
            newIn <- c.signIn("john.d")
          } yield assertTrue(
            r.status == Status.Ok,
            r.str("username").contains("john.d"),
            oldIn.status == Status.Forbidden,
            oldIn.str("error").contains("InvalidCredentials"),
            newIn.status == Status.Ok
          )
        },
        test("Keeping the own username is not a conflict") {
          for {
            c <- caller
            _ <- c.register("john")
            r <- c.put("/api/users/me", profile("john", "Інше"))
          } yield assertTrue(r.status == Status.Ok, r.str("displayName").contains("Інше"))
        },
        test("Taken username") {
          for {
            c    <- caller
            _    <- c.register("olena")
            _    <- c.register("john")
            r    <- c.put("/api/users/me", profile("Olena", "Нове ім'я"))
            name <- TestSql.strings("SELECT username || '/' || display_name FROM users WHERE username = 'john'")
          } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("UsernameTaken"), name == List("john/Тест"))
        },
        test("Invalid fields") {
          for {
            c    <- caller
            _    <- c.register("john")
            r    <- c.put("/api/users/me", profile("bad name", "   "))
            name <- TestSql.strings("SELECT username || '/' || display_name FROM users")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            fields(r) == List("username", "displayName"),
            name == List("john/Тест")
          )
        }
      ),
      suite("Change own password")(
        test("Password changed") {
          for {
            c      <- caller
            _      <- c.register("john")
            before <- c.get("/api/auth/session")
            _      <- twoSecondsLater
            r      <- c.post("/api/users/me/password", password(Pass, "brand new pass"))
            after  <- c.get("/api/auth/session")
            _      <- c.forget
            oldIn  <- c.signIn("john")
            newIn  <- c.signIn("john", "brand new pass")
          } yield assertTrue(
            r.status == Status.NoContent,
            TestApp.setCookie(r).exists(_.content.nonEmpty),
            before.status == Status.Ok,
            after.status == Status.Ok,
            after.str("expiresAt") == before.str("expiresAt"),
            oldIn.status == Status.Forbidden,
            newIn.status == Status.Ok
          )
        },
        test("Other devices are signed out") {
          for {
            both <- callers
            (first, second) = both
            _      <- first.register("john")
            _      <- second.signIn("john")
            _      <- twoSecondsLater
            r      <- first.post("/api/users/me/password", password(Pass, "brand new pass"))
            mine   <- first.get("/api/auth/session")
            theirs <- second.get("/api/auth/session")
          } yield assertTrue(
            r.status == Status.NoContent,
            mine.status == Status.Ok,
            theirs.status == Status.Unauthorized,
            theirs.str("error").contains("TokenRevoked"),
            theirs.str("message").exists(_.nonEmpty),
            theirs.at("details").contains(Json.Obj())
          )
        },
        test("The re-issued token is a cookie token") {
          for {
            c     <- caller
            reg   <- c.register("john")
            h     <- hasher
            users <- usersWith(h)
            ctx = UserContext(UserId.parse(idOf(reg)).toOption.get, TokenType.Bearer, TestApp.Now.plusSeconds(3600), TestApp.Now)
            token <- users.changePassword(PasswordChange(
              Password.unchecked(Pass),
              Password.unchecked("brand new pass")
            )).provideEnvironment(ZEnvironment(ctx))
            back <- TokenService.Live(TestApp.authConfig).decode(token.token)
          } yield assertTrue(back.tokenType == TokenType.Cookie)
        },
        test("The device keeps its wallet") {
          for {
            c      <- caller
            _      <- c.register("john")
            _      <- c.createWallet("Дім")
            _      <- twoSecondsLater
            r      <- c.post("/api/users/me/password", password(Pass, "brand new pass"))
            wallet <- c.get("/api/wallets/current")
          } yield assertTrue(r.status == Status.NoContent, wallet.status == Status.Ok, wallet.str("name").contains("Дім"))
        },
        test("Wrong current password") {
          for {
            both <- callers
            (first, second) = both
            _      <- first.register("john")
            _      <- second.signIn("john")
            _      <- twoSecondsLater
            hashes <- TestSql.strings("SELECT password_hash FROM user_credentials")
            r      <- first.post("/api/users/me/password", password("not the password", "brand new pass"))
            after  <- TestSql.strings("SELECT password_hash FROM user_credentials")
            other  <- second.get("/api/auth/session")
          } yield assertTrue(
            r.status == Status.Forbidden,
            r.str("error").contains("InvalidCredentials"),
            TestApp.setCookie(r).isEmpty,
            hashes == after,
            other.status == Status.Ok
          )
        },
        test("Short new password") {
          for {
            c      <- caller
            _      <- c.register("john")
            hashes <- TestSql.strings("SELECT password_hash FROM user_credentials")
            r      <- c.post("/api/users/me/password", password(Pass, "1234567"))
            after  <- TestSql.strings("SELECT password_hash FROM user_credentials")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            fields(r) == List("newPassword"),
            r.at("details", "fields").exists(_.toString.contains("\"minLength\":8")),
            hashes == after
          )
        },
        test("A token issued in the same second as the change stays valid") {
          for {
            both <- callers
            (first, second) = both
            _      <- first.register("john")
            _      <- second.signIn("john")
            r      <- first.post("/api/users/me/password", password(Pass, "brand new pass"))
            theirs <- second.get("/api/auth/session")
          } yield assertTrue(r.status == Status.NoContent, theirs.status == Status.Ok)
        }
      ),
      suite("Concurrent password change")(
        test("A sign-in whose password is replaced while it is verified gets no token") {
          for {
            c <- caller
            _ <- c.register("john")
            h <- hookedHasher(
              TestSql.execute("UPDATE user_credentials SET updated_at = updated_at + interval '1 second'").orDie
            )
            users  <- usersWith(h)
            result <- users.signIn(SignIn("john", Pass, false)).either
          } yield assertTrue(result.left.exists(_.isInstanceOf[InvalidCredentials]))
        },
        test("A sign-in without a concurrent change gets a token") {
          for {
            c      <- caller
            _      <- c.register("john")
            h      <- hasher
            users  <- usersWith(h)
            result <- users.signIn(SignIn("john", Pass, false)).either
          } yield assertTrue(result.isRight)
        },
        test("A password change whose current password was replaced while it is verified changes nothing") {
          for {
            c     <- caller
            reg   <- c.register("john")
            other <- hasher.flatMap(_.hash(Password.unchecked("replaced pass")))
            h     <- hookedHasher(TestSql.execute(s"UPDATE user_credentials SET password_hash = '$other'").orDie)
            users <- usersWith(h)
            ctx = UserContext(UserId.parse(idOf(reg)).toOption.get, TokenType.Bearer, TestApp.Now.plusSeconds(3600), TestApp.Now)
            result <- users.changePassword(PasswordChange(
              Password.unchecked(Pass),
              Password.unchecked("brand new pass")
            )).provideEnvironment(ZEnvironment(ctx)).either
            stored <- TestSql.strings("SELECT password_hash FROM user_credentials")
          } yield assertTrue(result.left.exists(_.isInstanceOf[InvalidCredentials]), stored == List(other))
        }
      ),
      suite("Token revocation")(
        test("Old token on user, wallet and admin routes") {
          for {
            both <- callers
            (first, second) = both
            _       <- first.register("john")
            _       <- promote("john")
            _       <- second.signIn("john")
            _       <- second.createWallet("Дім")
            _       <- twoSecondsLater
            _       <- first.post("/api/users/me/password", password(Pass, "brand new pass"))
            user    <- second.get("/api/auth/session")
            wallet  <- second.get("/api/wallets/current")
            admin   <- second.get("/api/admin/users")
            okAdmin <- first.get("/api/admin/users")
          } yield assertTrue(
            List(user, wallet, admin).forall(r => r.status == Status.Unauthorized && r.str("error").contains("TokenRevoked")),
            okAdmin.status == Status.Ok
          )
        },
        test("Token issued after the change") {
          for {
            both <- callers
            (first, second) = both
            _  <- first.register("john")
            _  <- twoSecondsLater
            _  <- first.post("/api/users/me/password", password(Pass, "brand new pass"))
            _  <- twoSecondsLater
            in <- second.signIn("john", "brand new pass")
            r  <- second.get("/api/auth/session")
          } yield assertTrue(in.status == Status.Ok, r.status == Status.Ok)
        }
      ),
      suite("Users list and roles")(
        test("Administrator lists users") {
          for {
            c    <- caller
            _    <- c.register("zoya")
            _    <- c.register("anna")
            _    <- c.register("root")
            _    <- promote("root")
            r    <- c.get("/api/admin/users")
            hash <- TestSql.strings("SELECT password_hash FROM user_credentials LIMIT 1")
          } yield assertTrue(
            r.status == Status.Ok,
            r.json match {
              case Json.Arr(items) => items.toList.flatMap(_.asInstanceOf[Json.Obj].get("username")).map(_.toString) ==
                  List("\"anna\"", "\"root\"", "\"zoya\"");
              case _ => false
            },
            r.at().exists(j => List("id", "role", "createdAt", "displayName").forall(k => j.toString.contains(s"\"$k\""))),
            !r.body.contains("password"),
            !hash.exists(r.body.contains)
          )
        },
        test("Not an administrator") {
          for {
            c    <- caller
            _    <- c.register("john")
            list <- c.get("/api/admin/users")
            set  <- c.put("/api/admin/users/1/role", """{"role":"Admin"}""")
          } yield assertTrue(
            list.status == Status.Forbidden,
            list.str("error").contains("AdminRequired"),
            set.status == Status.Forbidden
          )
        },
        test("Granting the role") {
          for {
            both <- callers
            (admin, olena) = both
            _      <- admin.register("root")
            _      <- promote("root")
            reg    <- olena.register("olena")
            before <- olena.get("/api/admin/users")
            r      <- admin.put(s"/api/admin/users/${idOf(reg)}/role", """{"role":"Admin"}""")
            after  <- olena.get("/api/admin/users")
          } yield assertTrue(
            before.status == Status.Forbidden,
            r.status == Status.Ok,
            r.str("role").contains("Admin"),
            after.status == Status.Ok
          )
        },
        test("Revoking the role") {
          for {
            both <- callers
            (admin, other) = both
            _     <- admin.register("root")
            _     <- promote("root")
            reg   <- other.register("olena")
            _     <- promote("olena")
            ok    <- other.get("/api/admin/users")
            r     <- admin.put(s"/api/admin/users/${idOf(reg)}/role", """{"role":"User"}""")
            after <- other.get("/api/admin/users")
          } yield assertTrue(
            ok.status == Status.Ok,
            r.status == Status.Ok,
            r.str("role").contains("User"),
            after.status == Status.Forbidden,
            after.str("error").contains("AdminRequired")
          )
        },
        test("Setting the role a user already has") {
          for {
            c   <- caller
            reg <- c.register("root")
            _   <- promote("root")
            r   <- c.put(s"/api/admin/users/${idOf(reg)}/role", """{"role":"Admin"}""")
          } yield assertTrue(r.status == Status.Ok, r.str("role").contains("Admin"))
        },
        test("The last administrator keeps the role") {
          for {
            c   <- caller
            reg <- c.register("root")
            _   <- promote("root")
            r   <- c.put(s"/api/admin/users/${idOf(reg)}/role", """{"role":"User"}""")
            now <- role("root")
          } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("LastAdmin"), now.contains("Admin"))
        },
        test("Concurrent revocations leave an administrator") {
          for {
            c     <- caller
            a     <- c.register("anna")
            b     <- c.register("boris")
            _     <- promote("anna")
            _     <- promote("boris")
            quill <- ZIO.service[WalletStateQuill]
            h     <- hasher
            admin = UserAdministrationLive(quill, h)
            ids   = List(idOf(a), idOf(b)).map(i => UserId.parse(i).toOption.get)
            result <- ZIO.foreachPar(ids)(id => admin.setRole(id, UserRole.User).either)
            admins <- TestSql.strings("SELECT count(*) FROM users WHERE role = 'Admin'")
          } yield assertTrue(
            result.count(_.isRight) == 1,
            result.exists(_.left.exists(_.isInstanceOf[LastAdmin])),
            admins == List("1")
          )
        },
        test("Unknown user") {
          for {
            c    <- caller
            _    <- c.register("root")
            _    <- promote("root")
            role <- c.put("/api/admin/users/12345/role", """{"role":"Admin"}""")
            pass <- c.post("/api/admin/users/12345/password", """{"newPassword":"brand new pass"}""")
          } yield assertTrue(
            role.status == Status.NotFound,
            role.str("error").contains("UserNotFound"),
            pass.status == Status.NotFound,
            pass.str("error").contains("UserNotFound")
          )
        }
      ),
      suite("Administrator sets a user's password")(
        test("Password set for a user") {
          for {
            both <- callers
            (admin, olena) = both
            _     <- admin.register("root")
            _     <- promote("root")
            reg   <- olena.register("olena")
            _     <- twoSecondsLater
            r     <- admin.post(s"/api/admin/users/${idOf(reg)}/password", """{"newPassword":"brand new pass"}""")
            old   <- olena.get("/api/auth/session")
            _     <- olena.forget
            oldIn <- olena.signIn("olena")
            newIn <- olena.signIn("olena", "brand new pass")
            mine  <- admin.get("/api/auth/session")
          } yield assertTrue(
            r.status == Status.NoContent,
            old.status == Status.Unauthorized,
            old.str("error").contains("TokenRevoked"),
            oldIn.status == Status.Forbidden,
            newIn.status == Status.Ok,
            mine.status == Status.Ok
          )
        },
        test("Short password") {
          for {
            both <- callers
            (admin, olena) = both
            _   <- admin.register("root")
            _   <- promote("root")
            reg <- olena.register("olena")
            r   <- admin.post(s"/api/admin/users/${idOf(reg)}/password", """{"newPassword":"short"}""")
          } yield assertTrue(r.status == Status.BadRequest, fields(r) == List("newPassword"))
        },
        test("Own account") {
          for {
            c      <- caller
            reg    <- c.register("root")
            _      <- promote("root")
            hashes <- TestSql.strings("SELECT password_hash FROM user_credentials")
            r      <- c.post(s"/api/admin/users/${idOf(reg)}/password", """{"newPassword":"brand new pass"}""")
            after  <- TestSql.strings("SELECT password_hash FROM user_credentials")
          } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("OwnPasswordReset"), hashes == after)
        }
      ),
      suite("Bootstrap administrator")(
        test("First start creates the administrator") {
          for {
            h     <- hasher
            hash  <- h.hash(Password.unchecked("bootstrap pass"))
            _     <- bootstrapWith("Boss", hash)
            c     <- caller
            in    <- c.signIn("boss", "bootstrap pass")
            admin <- c.get("/api/admin/users")
            row   <- TestSql.strings("SELECT username || '/' || display_name || '/' || role FROM users")
          } yield assertTrue(in.status == Status.Ok, admin.status == Status.Ok, row == List("boss/boss/Admin"))
        },
        test("A later start keeps the password") {
          for {
            h    <- hasher
            hash <- h.hash(Password.unchecked("bootstrap pass"))
            _    <- bootstrapWith("boss", hash)
            c    <- caller
            _    <- c.signIn("boss", "bootstrap pass")
            _    <- twoSecondsLater
            _    <- c.put("/api/users/me", profile("boss", "Бос"))
            _    <- c.post("/api/users/me/password", password("bootstrap pass", "changed pass1"))
            _    <- bootstrapWith("boss", hash)
            _    <- c.forget
            old  <- c.signIn("boss", "bootstrap pass")
            now  <- c.signIn("boss", "changed pass1")
            row  <- TestSql.strings("SELECT display_name || '/' || role FROM users")
            n    <- TestSql.count("users")
          } yield assertTrue(old.status == Status.Forbidden, now.status == Status.Ok, row == List("Бос/Admin"), n == 1)
        },
        test("An existing user becomes administrator") {
          for {
            h     <- hasher
            hash  <- h.hash(Password.unchecked("bootstrap pass"))
            c     <- caller
            _     <- c.register("john")
            _     <- bootstrapWith("john", hash)
            _     <- c.forget
            in    <- c.signIn("john")
            wrong <- c.signIn("john", "bootstrap pass")
            row   <- TestSql.strings("SELECT role FROM users")
            n     <- TestSql.count("user_credentials")
          } yield assertTrue(in.status == Status.Ok, wrong.status == Status.Forbidden, row == List("Admin"), n == 1)
        },
        test("Incomplete or invalid configuration is refused") {
          for {
            hash    <- hasher.flatMap(_.hash(Password.unchecked("bootstrap pass")))
            noHash  <- load(Map("BOOTSTRAP_ADMIN_USERNAME" -> "boss")).flip
            noName  <- load(Map("BOOTSTRAP_ADMIN_PASSWORD_HASH" -> hash)).flip
            plain   <- load(Map("BOOTSTRAP_ADMIN_USERNAME" -> "boss", "BOOTSTRAP_ADMIN_PASSWORD_HASH" -> "plaintext-secret")).flip
            badName <- load(Map("BOOTSTRAP_ADMIN_USERNAME" -> "a b", "BOOTSTRAP_ADMIN_PASSWORD_HASH" -> hash)).flip
          } yield assertTrue(
            ConfigSource.describe(noHash).contains("BOOTSTRAP_ADMIN_PASSWORD_HASH"),
            ConfigSource.describe(noName).contains("BOOTSTRAP_ADMIN_USERNAME"),
            ConfigSource.describe(plain).contains("BOOTSTRAP_ADMIN_PASSWORD_HASH"),
            !ConfigSource.describe(plain).contains("plaintext-secret"),
            ConfigSource.describe(badName).contains("BOOTSTRAP_ADMIN_USERNAME")
          )
        },
        test("A well-shaped hash the library cannot use is refused") {
          val shortSalt = "$argon2id$v=19$m=1024,t=1,p=1$AAAAAA$lt6NzFIPeUgGWmmTN8+Ycs61snwsZy1CIeCo0Q50ccE"
          for {
            r <- load(Map("BOOTSTRAP_ADMIN_USERNAME" -> "boss", "BOOTSTRAP_ADMIN_PASSWORD_HASH" -> shortSalt)).flip
          } yield assertTrue(
            !PasswordHasher.isValidHash(shortSalt),
            ConfigSource.describe(r).contains("BOOTSTRAP_ADMIN_PASSWORD_HASH"),
            !ConfigSource.describe(r).contains(shortSalt)
          )
        },
        test("The server bootstraps the administrator before serving") {
          for {
            h      <- hasher
            hash   <- h.hash(Password.unchecked("bootstrap pass"))
            server <- TestApp.server(bootstrapAdmin = Some(BootstrapAdmin(online.walletstate.users.api.Username.from("boss").get, hash)))
            fiber  <- server.start.fork
            _      <- live(ZIO.sleep(100.millis) *> TestSql.count("users")).repeatUntil(_ > 0).timeoutFail("no administrator")(30.seconds)
            c      <- TestApp.caller(server.app)
            in     <- c.signIn("boss", "bootstrap pass")
            admin  <- c.get("/api/admin/users")
            _      <- fiber.interrupt
          } yield assertTrue(in.status == Status.Ok, admin.status == Status.Ok)
        },
        test("Nothing is seeded when unset") {
          for {
            cfg   <- load(Map.empty)
            _     <- bootstrapWith("unused", "x").when(false)
            quill <- ZIO.service[WalletStateQuill]
            ids   <- ZIO.service[IdGenerator]
            _     <- AdminBootstrap(quill, ids, cfg).run
            n     <- TestSql.count("users")
          } yield assertTrue(cfg.bootstrapAdmin.isEmpty, n == 0)
        },
        test("A hash made with the argon2 command line tool is accepted") {
          val cli = "$argon2id$v=19$m=19456,t=2,p=1$NGJiZDAzYTk3OWRjM2VhNw$lt6NzFIPeUgGWmmTN8+Ycs61snwsZy1CIeCo0Q50ccE"
          for {
            h  <- hasher
            ok <- h.verify(cli, Password.unchecked("bootstrap pass"))
          } yield assertTrue(PasswordHasher.isValidHash(cli), ok, !PasswordHasher.isValidHash("bootstrap pass"))
        },
        test("A valid configuration is read") {
          for {
            hash <- hasher.flatMap(_.hash(Password.unchecked("bootstrap pass")))
            cfg  <- load(Map("BOOTSTRAP_ADMIN_USERNAME" -> "Boss", "BOOTSTRAP_ADMIN_PASSWORD_HASH" -> hash))
          } yield assertTrue(cfg.bootstrapAdmin.exists(a => a.username.value == "boss" && a.passwordHash == hash))
        }
      ),
      suite("Database checks")(
        test("Invalid rows are refused") {
          def insert(username: String, displayName: String) =
            TestSql.execute(s"INSERT INTO users (id, username, display_name, created_at) VALUES (1, '$username', '$displayName', now())").either
          for {
            upper   <- insert("Abc", "Name")
            short   <- insert("ab", "Name")
            space   <- insert("a b", "Name")
            long    <- insert("a" * 33, "Name")
            empty   <- insert("abc", "")
            padded  <- insert("abc", " Name")
            tooLong <- insert("abc", "n" * 65)
            ok      <- insert("a.b_c-9", "N" * 64)
          } yield assertTrue(
            List(upper, short, space, long, empty, padded, tooLong).forall(_.isLeft),
            ok.isRight
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
