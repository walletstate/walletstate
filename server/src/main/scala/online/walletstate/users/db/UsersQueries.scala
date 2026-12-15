package online.walletstate.users.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.UserId
import online.walletstate.users.api.*
import zio.*

import java.sql.SQLException
import java.time.Instant

final case class UserCredential(userId: UserId, passwordHash: String, updatedAt: Instant)

trait UsersQueries {
  val quill: WalletStateQuill
  import quill.*

  protected def insertUser(user: User): IO[SQLException, Unit] = run(query[User].insertValue(lift(user))).unit

  protected def insertCredential(c: UserCredential): IO[SQLException, Unit] =
    run(query[UserCredential].insertValue(lift(c))).unit

  protected def userById(id: UserId): IO[SQLException, Option[User]] =
    run(query[User].filter(_.id == lift(id))).map(_.headOption)

  protected def userWithCredential(username: Username): IO[SQLException, Option[(User, UserCredential)]] =
    run(
      query[User]
        .filter(_.username == lift(username))
        .join(query[UserCredential])
        .on(_.id == _.userId)
        .map((u, c) => (u, c))
    ).map(_.headOption)

  protected def userByUsername(username: Username): IO[SQLException, Option[User]] =
    run(query[User].filter(_.username == lift(username))).map(_.headOption)

  protected def allUsers: IO[SQLException, List[User]] = run(query[User].sortBy(_.username))

  protected def credentialOf(id: UserId): IO[SQLException, Option[UserCredential]] =
    run(query[UserCredential].filter(_.userId == lift(id))).map(_.headOption)

  protected def updateProfileRow(id: UserId, username: Username, displayName: DisplayName): IO[SQLException, Long] =
    run(query[User].filter(_.id == lift(id)).update(_.username -> lift(username), _.displayName -> lift(displayName)))

  protected def updatePasswordRow(id: UserId, hash: String, at: Instant): IO[SQLException, Long] =
    run(query[UserCredential].filter(_.userId == lift(id)).update(_.passwordHash -> lift(hash), _.updatedAt -> lift(at)))

  /** Replaces the password only while it is still `expected`: 0 rows when it was changed in the meantime. */
  protected def updatePasswordRowIf(id: UserId, expected: String, hash: String, at: Instant): IO[SQLException, Long] =
    run(
      query[UserCredential]
        .filter(c => c.userId == lift(id) && c.passwordHash == lift(expected))
        .update(_.passwordHash -> lift(hash), _.updatedAt -> lift(at))
    )

  protected def lockAdmins: IO[SQLException, List[UserId]] =
    run(quote(sql"SELECT id FROM users WHERE role = 'Admin' FOR UPDATE".as[Query[UserId]]))

  protected def updateRoleRow(id: UserId, role: UserRole): IO[SQLException, Long] =
    run(query[User].filter(_.id == lift(id)).update(_.role -> lift(role)))

  /** The id of the row with that username: the new user's own id when inserted, the existing one's when it only became an administrator. */
  protected def upsertAdmin(user: User): IO[SQLException, UserId] =
    run(query[User].insertValue(lift(user)).onConflictUpdate(_.username)((t, e) => t.role -> e.role).returning(_.id))
}
