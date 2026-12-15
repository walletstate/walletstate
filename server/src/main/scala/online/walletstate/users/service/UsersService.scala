package online.walletstate.users.service

import online.walletstate.auth.{AdminAccess, AuthConfig, AuthToken, TokenRevocation, TokenService}
import online.walletstate.common.context.{AuthContext, TokenType, UserContext, UserIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.common.ids.{IdGenerator, UserId}
import online.walletstate.users.db.{UserCredential, UsersQueries}
import online.walletstate.users.api.*
import online.walletstate.users.domain.*
import zio.*

import java.sql.SQLException
import java.time.Instant

final case class SignedIn(session: Session, token: AuthToken)

trait UsersService {
  def options: UIO[AuthOptions]
  def register(r: NewUser): IO[UsernameTaken | RegistrationClosed, SignedIn]
  def signIn(r: SignIn): IO[InvalidCredentials, SignedIn]
  def session: UserIO[Nothing, Session]
  def updateProfile(change: ProfileChange): UserIO[UsernameTaken, User]

  /** The caller's current context as a fresh token: the device that changed the password stays signed in. */
  def changePassword(change: PasswordChange): UserIO[InvalidCredentials, AuthToken]
}

final case class UsersServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    hasher: PasswordHasher,
    tokens: TokenService,
    config: UsersConfig,
    auth: AuthConfig
) extends UsersService,
      UsersQueries,
      AdminAccess,
      TokenRevocation {

  def options: UIO[AuthOptions] =
    ZIO.succeed(AuthOptions(config.registrationEnabled, auth.rememberMeTtl.toDays.toInt))

  def register(r: NewUser): IO[UsernameTaken | RegistrationClosed, SignedIn] =
    for {
      _    <- ZIO.fail(RegistrationClosed()).unless(config.registrationEnabled)
      hash <- hasher.hash(r.password)
      id   <- ids.next[UserId]
      now  <- WalletStateClock.now
      user = User(id, r.username, r.displayName, UserRole.User, now)
      _ <- quill
        .global(insertUser(user) *> insertCredential(UserCredential(id, hash, now)))
        .catchAll(e => if (isUniqueViolation(e)) ZIO.fail(UsernameTaken(r.username)) else ZIO.die(e))
      signedIn <- issue(user, rememberMe = false)
    } yield signedIn

  def signIn(r: SignIn): IO[InvalidCredentials, SignedIn] = {
    val password = Password.unchecked(r.password)
    val found    = Username.from(r.username) match {
      case Some(username) => quill.global(userWithCredential(username)).orDie
      case None           => ZIO.none
    }
    found.flatMap {
      case Some((user, credential)) =>
        for {
          _     <- hasher.verify(credential.passwordHash, password).filterOrFail(identity)(InvalidCredentials())
          again <- quill.global(credentialOf(user.id)).orDie
          _     <- ZIO.fail(InvalidCredentials()).unless(again.exists(_.updatedAt == credential.updatedAt))
        } yield user
      case None => hasher.verifyDummy(password) *> ZIO.fail(InvalidCredentials())
    }.flatMap(issue(_, r.rememberMe))
  }

  def session: UserIO[Nothing, Session] =
    ZIO.serviceWithZIO[UserContext] { ctx =>
      quill.global(userById(ctx.user))
        .orDie
        .someOrElseZIO(ZIO.dieMessage(s"Token of unknown user ${ctx.user.toLong}"))
        .map(Session(_, ctx.wallet, ctx.expiresAt))
    }

  def updateProfile(change: ProfileChange): UserIO[UsernameTaken, User] =
    ZIO.serviceWithZIO[UserContext] { ctx =>
      quill
        .global(
          updateProfileRow(ctx.user, change.username, change.displayName) *>
            userById(ctx.user).someOrElseZIO(ZIO.dieMessage(s"Token of unknown user ${ctx.user.toLong}"))
        )
        .catchAll(e => if (isUniqueViolation(e)) ZIO.fail(UsernameTaken(change.username)) else ZIO.die(e))
    }

  def changePassword(change: PasswordChange): UserIO[InvalidCredentials, AuthToken] =
    ZIO.serviceWithZIO[UserContext] { ctx =>
      val cookie = ctx.copy(tokenType = TokenType.Cookie)
      for {
        credential <- quill.global(credentialOf(ctx.user)).orDie.someOrElseZIO(ZIO.dieMessage(s"Token of unknown user ${ctx.user.toLong}"))
        _          <- hasher.verify(credential.passwordHash, change.current).filterOrFail(identity)(InvalidCredentials())
        hash       <- hasher.hash(change.next)
        now        <- WalletStateClock.now
        changed    <- quill.global(updatePasswordRowIf(ctx.user, credential.passwordHash, hash, now)).orDie
        _          <- ZIO.fail(InvalidCredentials()).when(changed == 0L)
        token      <- tokens.encode(cookie.wallet.fold[AuthContext](cookie)(cookie.inWallet))
      } yield token
    }

  def validFrom(user: UserId): UIO[Option[Instant]] =
    quill.global(credentialOf(user)).orDie.map(_.map(_.updatedAt))

  def isAdmin(user: UserId): UIO[Boolean] =
    quill.global(userById(user)).orDie.map(_.exists(_.role == UserRole.Admin))

  private def issue(user: User, rememberMe: Boolean): UIO[SignedIn] =
    for {
      expiresAt <- tokens.expiry(rememberMe)
      now       <- Clock.instant
      token     <- tokens.encode(UserContext(user.id, TokenType.Cookie, expiresAt, now))
    } yield SignedIn(Session(user, None, token.expiresAt), token)

  private def isUniqueViolation(e: SQLException): Boolean = e.getSQLState == "23505"
}

object UsersServiceLive {
  val layer = ZLayer.fromFunction(UsersServiceLive.apply)
}
