package online.walletstate.auth

import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.values.EnumCompanion
import zio.*
import zio.schema.{DeriveSchema, Schema}

/** What an access token may do: read only, or also change. */
enum AccessScope {
  case Read, ReadWrite
}

object AccessScope extends EnumCompanion[AccessScope] {
  given Schema[AccessScope] = DeriveSchema.gen[AccessScope]
}

/** Who a presented wallet token acts as, in which wallet and with which scope. */
final case class WalletGrant(user: UserId, wallet: WalletId, scope: AccessScope)

/** Who a presented admin token acts as; it opens no wallet. */
final case class AdminGrant(user: UserId, scope: AccessScope)

/**
 * Finds the grant of an access-token secret, one method for each target of a token; the wallets module implements it, as it does `WalletAccess`.
 */
trait AccessTokenResolver {
  def resolveWallet(secret: String): IO[AuthError, WalletGrant]
  def resolveAdmin(secret: String): IO[AuthError, AdminGrant]
}

object AccessTokenResolver {
  val denyAll: ULayer[AccessTokenResolver] = ZLayer.succeed(new AccessTokenResolver {
    def resolveWallet(secret: String): IO[AuthError, WalletGrant] = ZIO.fail(AuthError.InvalidToken)
    def resolveAdmin(secret: String): IO[AuthError, AdminGrant]   = ZIO.fail(AuthError.InvalidToken)
  })
}
