package online.walletstate.wallets.access.service

import online.walletstate.auth.{AccessGrant, AccessTokenResolver, AuthError, WalletAccess}
import online.walletstate.common.context.{UserContext, UserIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.access.db.{AccessTokenRow, AccessTokensQueries}
import online.walletstate.wallets.access.domain.*
import online.walletstate.wallets.management.service.WalletsService
import zio.*

trait AccessTokensService {
  def list: UserIO[Nothing, List[AccessTokenView]]
  def create(data: NewAccessToken): UserIO[AccessTokenWalletNotFound | AccessTokenLimitReached, CreatedAccessToken]
  def revoke(id: AccessTokenId): UserIO[AccessTokenNotFound, Unit]
}

final case class AccessTokensServiceLive(quill: WalletStateQuill, ids: IdGenerator, wallets: WalletsService, members: WalletAccess)
    extends AccessTokensService,
      AccessTokenResolver,
      AccessTokensQueries {

  def list: UserIO[Nothing, List[AccessTokenView]] =
    for {
      ctx    <- ZIO.service[UserContext]
      now    <- WalletStateClock.now
      tokens <- quill.global(tokensOf(ctx.user)).orDie
      names  <- wallets.names(tokens.map(_.walletId).distinct)
    } yield tokens.map(t => AccessTokenView.of(t, names.getOrElse(t.walletId, ""), now))

  def create(data: NewAccessToken): UserIO[AccessTokenWalletNotFound | AccessTokenLimitReached, CreatedAccessToken] =
    for {
      ctx    <- ZIO.service[UserContext]
      member <- members.isMember(ctx.user, data.walletId)
      _      <- ZIO.fail(AccessTokenWalletNotFound(data.walletId)).unless(member)
      now    <- WalletStateClock.now
      secret <- AccessSecret.generate
      id     <- ids.next[AccessTokenId]
      row = AccessTokenRow(
        id,
        ctx.user,
        data.walletId,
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
      names <- wallets.names(List(data.walletId))
    } yield CreatedAccessToken(AccessTokenView.of(row.token, names.getOrElse(data.walletId, ""), now), secret.value)

  def revoke(id: AccessTokenId): UserIO[AccessTokenNotFound, Unit] =
    for {
      ctx     <- ZIO.service[UserContext]
      removed <- quill.global(deleteToken(ctx.user, id)).orDie
      _       <- ZIO.fail(AccessTokenNotFound(id)).unless(removed)
    } yield ()

  def resolve(secret: String): IO[AuthError, AccessGrant] =
    for {
      parsed <- ZIO.fromOption(AccessSecret.parse(secret)).orElseFail(AuthError.InvalidToken)
      now    <- WalletStateClock.now
      token  <- quill.global(tokenByHash(parsed.hash)).orDie.someOrFail(AuthError.InvalidToken)
      _      <- ZIO.fail(AuthError.TokenExpired).when(token.expired(now))
      member <- members.isMember(token.userId, token.walletId)
      _      <- ZIO.fail(AuthError.NotWalletMember).unless(member)
      _      <- quill.global(touchToken(token.id, now, now.minus(AccessTokens.UsePrecision))).orDie
    } yield AccessGrant(token.userId, token.walletId, token.scope)
}

object AccessTokensServiceLive {
  val layer = ZLayer.fromFunction(AccessTokensServiceLive.apply)
}
