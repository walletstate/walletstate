package online.walletstate.auth

import online.walletstate.common.context.{AuthContext, TokenType, UserContext, WalletContext}
import online.walletstate.common.ids.{UserId, WalletId}
import pdi.jwt.exceptions.JwtExpirationException
import pdi.jwt.{Jwt, JwtAlgorithm, JwtClaim}
import zio.*
import zio.schema.codec.JsonCodec
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

final case class AuthToken(token: String, expiresAt: Instant)

trait TokenService {

  /** When a token issued now expires: the remember-me lifetime or the default one. */
  def expiry(rememberMe: Boolean): UIO[Instant]

  /** Signs the context; the token expires at `ctx.expiresAt`. */
  def encode(ctx: AuthContext): UIO[AuthToken]

  def decode(token: String): IO[AuthError, AuthContext]
}

object TokenService {

  private final case class Payload(user: UserId, wallet: Option[WalletId], tokenType: String)

  private object Payload {
    given Schema[Payload] = DeriveSchema.gen[Payload]
    private val codec     = JsonCodec.jsonCodec(summon[Schema[Payload]])

    def of(ctx: AuthContext): Payload = ctx match {
      case UserContext(user, t, _, _, _)        => Payload(user, None, t.toString)
      case WalletContext(user, wallet, t, _, _) => Payload(user, Some(wallet), t.toString)
    }

    def toJson(p: Payload): String                   = codec.encodeJson(p, None).toString
    def fromJson(s: String): Either[String, Payload] = codec.decodeJson(s)
  }

  final case class Live(config: AuthConfig) extends TokenService {
    private val algorithm = JwtAlgorithm.HS512
    private def key       = config.tokenSecret.stringValue

    def expiry(rememberMe: Boolean): UIO[Instant] =
      Clock.instant.map(_.plusMillis((if (rememberMe) config.rememberMeTtl else config.defaultTtl).toMillis))

    def encode(ctx: AuthContext): UIO[AuthToken] =
      Clock.instant.map { now =>
        val expiresAt = ctx.expiresAt.truncatedTo(java.time.temporal.ChronoUnit.SECONDS)
        val claim     = JwtClaim(
          content = Payload.toJson(Payload.of(ctx)),
          issuedAt = Some(now.getEpochSecond),
          expiration = Some(expiresAt.getEpochSecond)
        )
        AuthToken(Jwt.encode(claim, key, algorithm), expiresAt)
      }

    def decode(token: String): IO[AuthError, AuthContext] =
      ZIO.clockWith(_.javaClock).flatMap { clock =>
        ZIO
          .fromTry(Jwt(clock).decode(token, key, Seq(algorithm)))
          .mapError {
            case _: JwtExpirationException => AuthError.TokenExpired
            case _                         => AuthError.InvalidToken
          }
          .flatMap { claim =>
            for {
              payload <- ZIO.fromEither(Payload.fromJson(claim.content)).orElseFail(AuthError.InvalidToken)
              expires <- ZIO.fromOption(claim.expiration).orElseFail(AuthError.InvalidToken)
              issued  <- ZIO.fromOption(claim.issuedAt).orElseFail(AuthError.InvalidToken)
              ctx     <- toContext(payload, Instant.ofEpochSecond(expires), Instant.ofEpochSecond(issued))
            } yield ctx
          }
      }

    private def toContext(p: Payload, expiresAt: Instant, issuedAt: Instant): IO[AuthError, AuthContext] =
      ZIO
        .fromOption(TokenType.values.find(_.toString == p.tokenType))
        .orElseFail(AuthError.InvalidToken)
        .map(t =>
          p.wallet.fold[AuthContext](UserContext(p.user, t, expiresAt, issuedAt))(WalletContext(p.user, _, t, expiresAt, issuedAt))
        )
  }

  val layer: ZLayer[AuthConfig, Nothing, TokenService] = ZLayer.fromFunction(Live(_))
}
