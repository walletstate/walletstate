package online.walletstate.wallets.access.service

import online.walletstate.auth.{AccessTokenResolver, AdminAccess, AdminGrant, AuthError, WalletAccess, WalletGrant}
import online.walletstate.common.context.{UserContext, UserIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{IdGenerator, WalletId}
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.access.db.{AccessTokenRow, AccessTokensQueries}
import online.walletstate.wallets.access.domain.*
import online.walletstate.wallets.management.service.WalletsService
import zio.*

import java.time.Instant

trait AccessTokensService {
  def list: UserIO[Nothing, List[AccessTokenView]]
  def create(data: NewAccessToken): UserIO[AccessTokenWalletNotFound | AccessTokenAdminRequired | AccessTokenLimitReached, CreatedAccessToken]
  def revoke(id: AccessTokenId): UserIO[AccessTokenNotFound, Unit]
}

final case class AccessTokensServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    wallets: WalletsService,
    members: WalletAccess,
    admins: AdminAccess
) extends AccessTokensService,
      AccessTokenResolver,
      AccessTokensQueries {

  def list: UserIO[Nothing, List[AccessTokenView]] =
    for {
      ctx    <- ZIO.service[UserContext]
      now    <- WalletStateClock.now
      tokens <- quill.global(tokensOf(ctx.user)).orDie
      found  <- views(tokens, now)
    } yield found

  def create(data: NewAccessToken): UserIO[AccessTokenWalletNotFound | AccessTokenAdminRequired | AccessTokenLimitReached, CreatedAccessToken] =
    for {
      ctx <- ZIO.service[UserContext]
      _   <- data.target match {
        case AccessTarget.WalletTarget(wallet) => ZIO.fail(AccessTokenWalletNotFound(wallet)).unlessZIO(members.isMember(ctx.user, wallet))
        case AccessTarget.AdminTarget          => ZIO.fail(AccessTokenAdminRequired()).unlessZIO(admins.isAdmin(ctx.user))
      }
      now    <- WalletStateClock.now
      secret <- AccessSecret.generate
      id     <- ids.next[AccessTokenId]
      row = AccessTokenRow(
        id,
        ctx.user,
        data.target.kind,
        data.target.wallet,
        data.name,
        data.scope,
        secret.hash,
        secret.hint,
        now,
        AccessTokenExpiry.expiresAt(now, data.expiresInDays),
        None
      )
      _ <- quill.global[Any, AccessTokenLimitReached, Unit](
        for {
          _     <- lockUser(ctx.user).orDie
          count <- countTokens(ctx.user).orDie
          _     <- ZIO.fail(AccessTokenLimitReached(AccessTokens.Limit)).when(count >= AccessTokens.Limit)
          _     <- insertToken(row).orDie
        } yield ()
      )
      created <- views(List(row.token), now)
    } yield CreatedAccessToken(created.head, secret.value)

  def revoke(id: AccessTokenId): UserIO[AccessTokenNotFound, Unit] =
    for {
      ctx     <- ZIO.service[UserContext]
      removed <- quill.global(deleteToken(ctx.user, id)).orDie
      _       <- ZIO.fail(AccessTokenNotFound(id)).unless(removed)
    } yield ()

  def resolveWallet(secret: String): IO[AuthError, WalletGrant] =
    for {
      now   <- WalletStateClock.now
      found <- presented(secret, now)(_.wallet)
      (token, wallet) = found
      member <- members.isMember(token.userId, wallet)
      _      <- ZIO.fail(AuthError.NotWalletMember).unless(member)
      _      <- used(token, now)
    } yield WalletGrant(token.userId, wallet, token.scope)

  def resolveAdmin(secret: String): IO[AuthError, AdminGrant] =
    for {
      now   <- WalletStateClock.now
      found <- presented(secret, now)(target => Option.when(target == AccessTarget.AdminTarget)(()))
      (token, _) = found
      admin <- admins.isAdmin(token.userId)
      _     <- ZIO.fail(AuthError.AdminRequired).unless(admin)
      _     <- used(token, now)
    } yield AdminGrant(token.userId, token.scope)

  // The token of the secret when it is of the wanted target and has not expired; one of the other target is as unknown as no token.
  private def presented[A](secret: String, now: Instant)(wanted: AccessTarget => Option[A]): IO[AuthError, (AccessToken, A)] =
    for {
      parsed <- ZIO.fromOption(AccessSecret.parse(secret)).orElseFail(AuthError.InvalidToken)
      token  <- quill.global(tokenByHash(parsed.hash)).orDie.someOrFail(AuthError.InvalidToken)
      opened <- ZIO.fromOption(wanted(token.target)).orElseFail(AuthError.InvalidToken)
      _      <- ZIO.fail(AuthError.TokenExpired).when(token.expired(now))
    } yield (token, opened)

  private def used(token: AccessToken, now: Instant): UIO[Unit] =
    quill.global(touchToken(token.id, now, now.minus(AccessTokens.UsePrecision))).orDie

  private def views(tokens: List[AccessToken], now: Instant): UIO[List[AccessTokenView]] =
    wallets.names(tokens.flatMap(_.target.wallet).distinct).map(names =>
      tokens.map(token => AccessTokenView.of(token, (id: WalletId) => names.getOrElse(id, ""), now))
    )
}

object AccessTokensServiceLive {
  val layer = ZLayer.fromFunction(AccessTokensServiceLive.apply)
}
