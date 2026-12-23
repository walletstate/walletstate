package online.walletstate.auth

import online.walletstate.common.config.ConfigSource
import online.walletstate.common.context.*
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.testkit.TestHttp
import pdi.jwt.{Jwt, JwtAlgorithm, JwtClaim, JwtOptions}
import zio.*
import zio.http.*
import zio.http.endpoint.Endpoint
import zio.test.*

object AuthSpec extends ZIOSpecDefault {

  private val user   = UserId.fromLong(11L)
  private val wallet = WalletId.fromLong(22L)

  private val publicProbe = Endpoint(RoutePattern.GET / "public").out[String]
  private val userProbe   = Endpoint(RoutePattern.GET / "me").out[String]
  private val walletProbe = Endpoint(RoutePattern.GET / "wallet").out[String]
  private val adminProbe  = Endpoint(RoutePattern.GET / "admin").out[String]

  private val routes: URIO[AuthMiddleware, Routes[Any, Response]] =
    ZIO.serviceWith[AuthMiddleware] { auth =>
      val public = Routes(publicProbe.implement(_ => ZIO.succeed("public")))
      val users  = Routes(
        userProbe.implement(_ => ZIO.serviceWith[UserContext](c => s"${c.user.toLong}:${c.tokenType}"))
      ) @@ auth.user
      val wallets = Routes(
        walletProbe.implement(_ => ZIO.serviceWith[WalletContext](c => s"${c.user.toLong}:${c.wallet.toLong}"))
      ) @@ auth.wallet
      val admins = Routes(adminProbe.implement(_ => ZIO.serviceWith[UserContext](_ => "admin"))) @@ auth.admin
      public ++ users ++ wallets ++ admins
    }

  private def call(path: String, f: Request => Request = identity) =
    routes.flatMap(r => TestHttp.run(r, f(Request.get(TestHttp.url(path)))))

  private def token(ctx: AuthContext) = ZIO.serviceWithZIO[TokenService](_.encode(ctx)).map(_.token)

  private def cookie(t: String): Request => Request = _.addCookie(Cookie.Request(AuthCookies.Name, t))
  private def bearer(t: String): Request => Request = _.addHeader(Header.Authorization.Bearer(t))
  private val expires                               = java.time.Instant.EPOCH.plusSeconds(8 * 3600)
  private val userCtx                               = UserContext(user, TokenType.Cookie, expires, expires)
  private val walletCtx                             = WalletContext(user, wallet, TokenType.Cookie, expires, expires)

  private def layers(admins: ULayer[AdminAccess]) =
    ZLayer.make[AuthMiddleware & TokenService](
      AuthConfig.layer.orDie,
      TokenService.layer,
      WalletAccess.allowAll,
      admins,
      TokenRevocation.allowAll,
      AuthMiddleware.layer
    )

  private val otherSecret =
    TokenService.Live(AuthConfig(Config.Secret("other-secret"), 8.hours, 90.days))

  def spec = suite("Auth contexts for routes")(
    test("public route needs no token") {
      for {
        r <- call("/public")
      } yield assertTrue(r.status == Status.Ok)
    },
    test("missing, expired or badly signed token is rejected") {
      for {
        missing <- call("/me")
        t       <- token(userCtx)
        _       <- TestClock.adjust(9.hours)
        expired <- call("/me", cookie(t))
        forged  <- otherSecret.encode(userCtx)
        bad     <- call("/me", cookie(forged.token))
      } yield assertTrue(
        missing.status == Status.Unauthorized,
        missing.str("error").contains("NoToken"),
        missing.str("message").contains("Authentication token is missing"),
        missing.at("details").contains(zio.json.ast.Json.Obj()),
        expired.status == Status.Unauthorized,
        expired.str("error").contains("TokenExpired"),
        bad.status == Status.Unauthorized,
        bad.str("error").contains("InvalidToken")
      )
    },
    test("user token on a wallet route asks for a wallet") {
      for {
        t <- token(userCtx)
        r <- call("/wallet", cookie(t))
      } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("WalletContextRequired"))
    },
    test("valid context reaches the handler") {
      for {
        t   <- token(walletCtx)
        asW <- call("/wallet", cookie(t))
        asU <- call("/me", cookie(t))
      } yield assertTrue(asW.body == "\"11:22\"", asU.body == "\"11:Cookie\"")
    },
    test("every token type reaches only its own levels") {
      val wallets                 = List(TokenType.Cookie, TokenType.Bearer, TokenType.Mcp).map(t => WalletContext(user, wallet, t, expires, expires))
      val users                   = List(TokenType.Cookie, TokenType.Bearer, TokenType.McpAdmin).map(t => UserContext(user, t, expires, expires))
      def reach(ctx: AuthContext) =
        for {
          t   <- token(ctx)
          all <- ZIO.foreach(List("/me", "/admin", "/wallet"))(path => call(path, bearer(t)))
        } yield all.map(r => r.status.code -> r.str("error").getOrElse(""))
      val ok      = 200 -> ""
      val invalid = 401 -> "InvalidToken"
      val noAdmin = 403 -> "AdminRequired"
      val asAdmin = ZLayer.succeed(new AdminAccess {
        def isAdmin(user: UserId): UIO[Boolean] = ZIO.succeed(true)
      })
      (for {
        inWallet <- ZIO.foreach(wallets)(reach)
        noWallet <- ZIO.foreach(users)(reach)
        plain    <- ZIO.foreach(users)(reach).provide(layers(AdminAccess.denyAll))
      } yield assertTrue(
        inWallet == List(List(ok, ok, ok), List(ok, ok, ok), List(invalid, invalid, ok)),
        noWallet == List(
          List(ok, ok, 401      -> "WalletContextRequired"),
          List(ok, ok, 401      -> "WalletContextRequired"),
          List(invalid, ok, 401 -> "WalletContextRequired")
        ),
        plain.map(_(1)) == List(noAdmin, noAdmin, noAdmin)
      )).provide(layers(asAdmin))
    },
    test("cookie and bearer resolve the same context") {
      for {
        t <- token(walletCtx)
        c <- call("/wallet", cookie(t))
        b <- call("/wallet", bearer(t))
      } yield assertTrue(c.status == Status.Ok, c.body == b.body)
    },
    test("a token without iat is invalid") {
      for {
        t <- token(userCtx)
        claim = Jwt.decode(t, "test-secret", Seq(JwtAlgorithm.HS512), JwtOptions(expiration = false)).get
        noIat = Jwt.encode(JwtClaim(content = claim.content, expiration = claim.expiration), "test-secret", JwtAlgorithm.HS512)
        r <- call("/me", cookie(noIat))
      } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("InvalidToken"))
    },
    test("a token of a user without credentials is invalid") {
      val unknown = ZLayer.succeed(new TokenRevocation {
        def validFrom(user: UserId): UIO[Option[java.time.Instant]] = ZIO.none
      })
      (for {
        t <- token(userCtx)
        r <- call("/me", cookie(t))
      } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("InvalidToken")))
        .provide(AuthConfig.layer.orDie, TokenService.layer, WalletAccess.allowAll, AdminAccess.denyAll, unknown, AuthMiddleware.layer)
    },
    test("revoked membership is refused on wallet routes") {
      val denyAll = ZLayer.succeed(new WalletAccess {
        def isMember(user: UserId, wallet: WalletId): UIO[Boolean] = ZIO.succeed(false)
      })
      (for {
        t <- token(walletCtx)
        r <- call("/wallet", cookie(t))
      } yield assertTrue(
        r.status == Status.Forbidden,
        r.str("error").contains("NotWalletMember"),
        r.at("details").contains(zio.json.ast.Json.Obj())
      ))
        .provide(AuthConfig.layer.orDie, TokenService.layer, denyAll, AdminAccess.denyAll, TokenRevocation.allowAll, AuthMiddleware.layer)
    }
  ).provide(AuthConfig.layer.orDie, TokenService.layer, WalletAccess.allowAll, AdminAccess.denyAll, TokenRevocation.allowAll, AuthMiddleware.layer) @@
    TestAspect.withConfigProvider(ConfigSource.providerFor(Map("AUTH_TOKEN_SECRET" -> "test-secret")))
}
