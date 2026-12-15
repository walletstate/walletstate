package online.walletstate.users.service

import online.walletstate.common.context.{UserContext, UserIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.UserId
import online.walletstate.common.time.WalletStateClock
import online.walletstate.users.api.*
import online.walletstate.users.db.UsersQueries
import zio.*

final case class UserAdministrationLive(quill: WalletStateQuill, hasher: PasswordHasher) extends UserAdministration, UsersQueries {

  def list: UIO[List[User]] = quill.global(allUsers).orDie

  def setRole(id: UserId, role: UserRole): IO[UserNotFound | LastAdmin, User] =
    quill.global(
      for {
        admins <- lockAdmins.orDie
        user   <- userById(id).orDie.someOrFail(UserNotFound(id))
        _      <- ZIO.fail(LastAdmin()).when(role == UserRole.User && admins == List(id))
        _      <- updateRoleRow(id, role).orDie
      } yield user.copy(role = role)
    )

  def setPassword(id: UserId, password: Password): UserIO[UserNotFound | OwnPasswordReset, Unit] =
    for {
      ctx  <- ZIO.service[UserContext]
      _    <- ZIO.fail(OwnPasswordReset()).when(ctx.user == id)
      hash <- hasher.hash(password)
      now  <- WalletStateClock.now
      _    <- quill.global(updatePasswordRow(id, hash, now)).orDie.filterOrFail(_ > 0)(UserNotFound(id))
    } yield ()
}

object UserAdministrationLive {
  val layer = ZLayer.fromFunction(UserAdministrationLive.apply)
}
