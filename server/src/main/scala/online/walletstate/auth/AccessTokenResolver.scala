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

/** Who a presented access token acts as, in which wallet and with which scope. */
final case class AccessGrant(user: UserId, wallet: WalletId, scope: AccessScope)

/** Finds the grant of an access-token secret; the wallets module implements it, as it does `WalletAccess`. */
trait AccessTokenResolver {
  def resolve(secret: String): IO[AuthError, AccessGrant]
}

object AccessTokenResolver {
  val denyAll: ULayer[AccessTokenResolver] = ZLayer.succeed(new AccessTokenResolver {
    def resolve(secret: String): IO[AuthError, AccessGrant] = ZIO.fail(AuthError.InvalidToken)
  })
}
