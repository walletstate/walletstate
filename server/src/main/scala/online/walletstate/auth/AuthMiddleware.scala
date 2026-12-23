package online.walletstate.auth

import online.walletstate.common.context.{AuthContext, TokenType, UserContext, WalletContext}
import online.walletstate.common.http.{ApiErrors, ErrorBody}
import online.walletstate.common.ids.{UserId, WalletId}
import zio.*
import zio.http.*
import zio.schema.DeriveSchema
import zio.schema.codec.JsonCodec

trait WalletAccess {
  def isMember(user: UserId, wallet: WalletId): UIO[Boolean]
}

object WalletAccess {
  val allowAll: ULayer[WalletAccess] = ZLayer.succeed(new WalletAccess {
    def isMember(user: UserId, wallet: WalletId): UIO[Boolean] = ZIO.succeed(true)
  })
}

trait AdminAccess {
  def isAdmin(user: UserId): UIO[Boolean]
}

/** When the user's tokens became valid: tokens issued before it are revoked; `None` for an unknown user. */
trait TokenRevocation {
  def validFrom(user: UserId): UIO[Option[java.time.Instant]]
}

object TokenRevocation {
  val allowAll: ULayer[TokenRevocation] = ZLayer.succeed(new TokenRevocation {
    def validFrom(user: UserId): UIO[Option[java.time.Instant]] = ZIO.some(java.time.Instant.EPOCH)
  })
}

object AdminAccess {
  val denyAll: ULayer[AdminAccess] = ZLayer.succeed(new AdminAccess {
    def isAdmin(user: UserId): UIO[Boolean] = ZIO.succeed(false)
  })
}

object AuthCookies {
  val Name = "auth"

  def token(request: Request): Option[String] =
    request.header(Header.Authorization).collect { case Header.Authorization.Bearer(t) => t.stringValue }
      .orElse(request.cookie(Name).map(_.content))

  /** The request reached the server over HTTPS through a proxy (the server itself never terminates TLS). */
  def isSecure(forwardedProto: Option[String]): Boolean = forwardedProto.exists(_.trim.equalsIgnoreCase("https"))

  def set(token: AuthToken, now: java.time.Instant, secure: Boolean): Header.SetCookie =
    cookie(token.token, java.time.Duration.between(now, token.expiresAt).toSeconds.max(0L), secure)

  def clear(secure: Boolean): Header.SetCookie = cookie("", 0L, secure)

  /** The response value with the cookie of `token`, `Secure` when the request came over HTTPS. */
  def withCookie[A](forwardedProto: Option[String])(value: A, token: AuthToken): UIO[(A, Header.SetCookie)] =
    Clock.instant.map(now => (value, set(token, now, isSecure(forwardedProto))))

  private def cookie(content: String, maxAgeSeconds: Long, secure: Boolean): Header.SetCookie =
    Header.SetCookie(
      Cookie.Response(
        name = Name,
        content = content,
        maxAge = Some(java.time.Duration.ofSeconds(maxAgeSeconds)),
        path = Some(Path.root),
        isSecure = secure,
        isHttpOnly = true,
        sameSite = Some(Cookie.SameSite.Lax)
      )
    )
}

final case class AuthMiddleware(tokens: TokenService, access: WalletAccess, admins: AdminAccess, revocation: TokenRevocation) {

  val user: HandlerAspect[Any, UserContext] =
    HandlerAspect.customAuthProvidingZIO { request =>
      resolve(request).flatMap(only(AuthMiddleware.Session)).map(ctx => Some(userOf(ctx)))
    }

  /** The user level plus the caller's current role, read on every request. */
  val admin: HandlerAspect[Any, UserContext] =
    HandlerAspect.customAuthProvidingZIO { request =>
      resolve(request).flatMap(only(AuthMiddleware.Session + TokenType.McpAdmin)).flatMap { ctx =>
        admins.isAdmin(ctx.user).flatMap {
          case true  => ZIO.some(userOf(ctx))
          case false => ZIO.fail(AuthMiddleware.response(AuthError.AdminRequired))
        }
      }
    }

  val wallet: HandlerAspect[Any, WalletContext] =
    HandlerAspect.customAuthProvidingZIO { request =>
      resolve(request).flatMap {
        case ctx: WalletContext =>
          access.isMember(ctx.user, ctx.wallet).flatMap {
            case true  => ZIO.some(ctx)
            case false => ZIO.fail(AuthMiddleware.response(AuthError.NotWalletMember))
          }
        case _: UserContext => ZIO.fail(AuthMiddleware.response(AuthError.WalletContextRequired))
      }
    }

  private def userOf(ctx: AuthContext): UserContext = ctx match {
    case u: UserContext   => u
    case w: WalletContext => w.userContext
  }

  private def resolve(request: Request) =
    ZIO
      .fromOption(AuthCookies.token(request))
      .orElseFail(AuthError.NoToken)
      .flatMap(tokens.decode)
      .flatMap(notRevoked)
      .mapError(AuthMiddleware.response)

  private def only(types: Set[TokenType])(ctx: AuthContext): IO[Response, AuthContext] =
    if (types.contains(ctx.tokenType)) ZIO.succeed(ctx) else ZIO.fail(AuthMiddleware.response(AuthError.InvalidToken))

  private def notRevoked(ctx: AuthContext): IO[AuthError, AuthContext] =
    revocation.validFrom(ctx.user).flatMap {
      case None                                                                      => ZIO.fail(AuthError.InvalidToken)
      case Some(validFrom) if ctx.issuedAt.getEpochSecond < validFrom.getEpochSecond => ZIO.fail(AuthError.TokenRevoked)
      case Some(_)                                                                   => ZIO.succeed(ctx)
    }
}

object AuthMiddleware {
  private val Session: Set[TokenType] = Set(TokenType.Cookie, TokenType.Bearer)

  private final case class NoDetails()

  private val bodyCodec = JsonCodec.jsonCodec(DeriveSchema.gen[ErrorBody[NoDetails]])

  /** The error in the API's `{ error, message, details }` shape, with the status of its category. */
  def response(e: AuthError): Response =
    Response(
      status = ApiErrors.status(e),
      headers = Headers(Header.ContentType(MediaType.application.json)),
      body = Body.fromString(bodyCodec.encodeJson(ErrorBody(ApiErrors.code(e), e.message, NoDetails()), None).toString)
    )

  val layer: ZLayer[TokenService & WalletAccess & AdminAccess & TokenRevocation, Nothing, AuthMiddleware] =
    ZLayer.fromFunction(AuthMiddleware(_, _, _, _))
}
