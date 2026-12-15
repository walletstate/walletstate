package online.walletstate.wallets.management.service

import online.walletstate.common.context.{UserContext, UserIO, WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.management.db.{InvitesQueries, WalletsQueries}
import online.walletstate.wallets.management.domain.*
import zio.*

trait InvitesService {
  def create: WalletIO[Nothing, WalletInvite]
  def join(code: InviteCode): UserIO[InviteNotFound | InviteExpired | AlreadyWalletMember, EnteredWallet]
}

final case class InvitesServiceLive(quill: WalletStateQuill, ids: IdGenerator, entry: WalletEntry)
    extends InvitesService,
      InvitesQueries,
      WalletsQueries {

  def create: WalletIO[Nothing, WalletInvite] =
    for {
      ctx  <- ZIO.service[WalletContext]
      id   <- ids.next[WalletInviteId]
      code <- InviteCode.generate
      now  <- WalletStateClock.now
      invite = WalletInvite(id, ctx.wallet, code, ctx.user, now.plus(WalletInvite.Validity))
      _ <- quill.global(deleteExpiredInvites(ctx.wallet, now).orDie *> insertInvite(invite).orDie)
    } yield invite

  def join(code: InviteCode): UserIO[InviteNotFound | InviteExpired | AlreadyWalletMember, EnteredWallet] =
    for {
      ctx    <- ZIO.service[UserContext]
      now    <- WalletStateClock.now
      wallet <- quill.global[Any, InviteNotFound | InviteExpired | AlreadyWalletMember, Wallet](
        for {
          taken  <- takeInvite(code).orDie
          invite <- ZIO.fromOption(taken).orElseFail(InviteNotFound())
          _      <- ZIO.fail(InviteExpired()).when(!invite.validTo.isAfter(now))
          added  <- insertMemberIfAbsent(WalletUser(invite.walletId, ctx.user, WalletRole.Member, now)).orDie
          _      <- ZIO.fail(AlreadyWalletMember(invite.walletId)).unless(added)
          joined <- walletById(invite.walletId).orDie.someOrElseZIO(ZIO.dieMessage("An invited wallet is missing"))
        } yield joined
      )
      entered <- entry.enterAs(ctx, wallet)
    } yield entered
}

object InvitesServiceLive {
  val layer = ZLayer.fromFunction(InvitesServiceLive.apply)
}
