package online.walletstate.wallets.management.db

import io.getquill.*
import io.getquill.extras.InstantOps
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import online.walletstate.wallets.management.domain.*
import zio.*

import java.sql.SQLException
import java.time.Instant

trait InvitesQueries {
  val quill: WalletStateQuill
  import quill.*

  protected def insertInvite(invite: WalletInvite): IO[SQLException, Unit] = run(query[WalletInvite].insertValue(lift(invite))).unit

  protected def deleteExpiredInvites(wallet: WalletId, now: Instant): IO[SQLException, Unit] =
    run(query[WalletInvite].filter(i => i.walletId == lift(wallet) && i.validTo <= lift(now)).delete).unit

  /** Takes the invite out in one statement: of two concurrent callers, the second finds no row. */
  protected def takeInvite(code: InviteCode): IO[SQLException, Option[WalletInvite]] =
    run(query[WalletInvite].filter(_.code == lift(code)).delete.returningMany(i => i)).map(_.headOption)

  /** Whether the user was added; a user who already belongs to the wallet is left as they are. */
  protected def insertMemberIfAbsent(m: WalletUser): IO[SQLException, Boolean] =
    run(query[WalletUser].insertValue(lift(m)).onConflictIgnore).map(_ > 0)
}
