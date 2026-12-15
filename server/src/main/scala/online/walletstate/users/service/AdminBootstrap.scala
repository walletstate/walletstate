package online.walletstate.users.service

import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{IdGenerator, UserId}
import online.walletstate.common.time.WalletStateClock
import online.walletstate.users.api.*
import online.walletstate.users.db.{UserCredential, UsersQueries}
import zio.*

/** Creates the configured administrator or gives the existing user of that username the role; never touches an existing password. */
final case class AdminBootstrap(quill: WalletStateQuill, ids: IdGenerator, config: UsersConfig) extends UsersQueries {

  val run: UIO[Unit] =
    ZIO.foreachDiscard(config.bootstrapAdmin) { admin =>
      for {
        id   <- ids.next[UserId]
        now  <- WalletStateClock.now
        name <- ZIO.fromOption(DisplayName.from(admin.username.value)).orDieWith(_ => new IllegalStateException("Username is not a display name"))
        user = User(id, admin.username, name, UserRole.Admin, now)
        _ <- quill
          .global(upsertAdmin(user).flatMap(stored => insertCredential(UserCredential(id, admin.passwordHash, now)).when(stored == id)))
          .orDie
        _ <- ZIO.logInfo("Bootstrap administrator ensured")
      } yield ()
    }
}

object AdminBootstrap {
  val layer = ZLayer.fromFunction(AdminBootstrap.apply)
}
