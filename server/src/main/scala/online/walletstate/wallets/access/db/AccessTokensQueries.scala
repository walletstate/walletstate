package online.walletstate.wallets.access.db

import io.getquill.*
import io.getquill.extras.InstantOps
import online.walletstate.auth.AccessScope
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.wallets.access.domain.*
import zio.*

import java.sql.SQLException
import java.time.Instant

/** A token as stored: the entity and the hash of its secret. */
final case class AccessTokenRow(
    id: AccessTokenId,
    userId: UserId,
    target: AccessTargetKind,
    walletId: Option[WalletId],
    name: AccessTokenName,
    scope: AccessScope,
    secretHash: Array[Byte],
    hint: String,
    createdAt: Instant,
    expiresAt: Option[Instant],
    lastUsedAt: Option[Instant]
) {
  def token: AccessToken = {
    val opens = (target, walletId) match {
      case (AccessTargetKind.Wallet, Some(wallet)) => AccessTarget.WalletTarget(wallet)
      case (AccessTargetKind.Admin, None)          => AccessTarget.AdminTarget
      case _                                       => throw new IllegalStateException(s"Invalid stored target of token ${id}")
    }
    AccessToken(id, userId, opens, name, scope, hint, createdAt, expiresAt, lastUsedAt)
  }
}

trait AccessTokensQueries {
  val quill: WalletStateQuill
  import quill.*

  private inline def rows = quote(querySchema[AccessTokenRow]("access_tokens"))

  protected def insertToken(row: AccessTokenRow): IO[SQLException, Unit] = run(rows.insertValue(lift(row))).unit

  /** Serializes the creations of one user until the transaction ends, so the limit holds under concurrent requests. */
  protected def lockUser(user: UserId): IO[SQLException, Unit] =
    run(
      quote(
        sql"SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(AccessTokensQueries.LockKey)}, hashtext(${lift(user.toLong.toString)}))) AS locked"
          .as[Query[Int]]
      )
    ).unit

  protected def countTokens(user: UserId): IO[SQLException, Long] = run(rows.filter(_.userId == lift(user)).size)

  protected def tokensOf(user: UserId): IO[SQLException, List[AccessToken]] =
    run(rows.filter(_.userId == lift(user)).sortBy(r => (r.createdAt, r.id))(using Ord(Ord.desc, Ord.desc))).map(_.map(_.token))

  protected def deleteToken(user: UserId, id: AccessTokenId): IO[SQLException, Boolean] =
    run(rows.filter(r => r.id == lift(id) && r.userId == lift(user)).delete).map(_ > 0)

  protected def tokenByHash(hash: Array[Byte]): IO[SQLException, Option[AccessToken]] =
    run(rows.filter(_.secretHash == lift(hash))).map(_.headOption.map(_.token))

  /** Records a use, unless one was recorded since `before`. */
  protected def touchToken(id: AccessTokenId, now: Instant, before: Instant): IO[SQLException, Unit] =
    run(
      rows
        .filter(r => r.id == lift(id) && (r.lastUsedAt.isEmpty || r.lastUsedAt.exists(_ <= lift(before))))
        .update(_.lastUsedAt -> lift(Option(now)))
    ).unit
}

object AccessTokensQueries {
  val LockKey: Int = 7350009
}
