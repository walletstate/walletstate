package online.walletstate.users.api

import online.walletstate.common.context.UserIO
import online.walletstate.common.ids.UserId
import zio.*
import zio.schema.{DeriveSchema, Schema}

final case class SetRole(role: UserRole)

object SetRole {
  given Schema[SetRole] = DeriveSchema.gen[SetRole]
}

final case class SetPassword(newPassword: String)

object SetPassword {
  given Schema[SetPassword] = DeriveSchema.gen[SetPassword]
}

/** What administrators do with other users; the caller is the administrator in the context. */
trait UserAdministration {

  /** Every user ordered by username. */
  def list: UIO[List[User]]

  /** Refuses to take `Admin` from the only administrator. */
  def setRole(id: UserId, role: UserRole): IO[UserNotFound | LastAdmin, User]

  /** Revokes the user's tokens issued before; not for the caller's own account. */
  def setPassword(id: UserId, password: Password): UserIO[UserNotFound | OwnPasswordReset, Unit]
}
