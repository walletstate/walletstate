package online.walletstate.wallets.management.service

import online.walletstate.auth.WalletAccess
import online.walletstate.common.context.{UserContext, UserIO, WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.common.ids.{IdGenerator, UserId, WalletId}
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.DisplayAssetNotEnabled
import online.walletstate.wallets.assets.service.WalletAssetsService
import online.walletstate.wallets.management.db.WalletsQueries
import online.walletstate.wallets.management.domain.*
import zio.*

trait WalletsService {
  def list: UserIO[Nothing, List[WalletSummary]]
  def create(data: NewWallet): UserIO[Nothing, EnteredWallet]
  def enter(id: WalletId): UserIO[WalletNotFound, EnteredWallet]
  def current: WalletIO[Nothing, Wallet]

  /** The names of the wallets that exist among `ids`, whoever asks. */
  def names(ids: List[WalletId]): UIO[Map[WalletId, String]]
  def update(data: WalletUpdate): WalletIO[NotWalletOwner | DisplayAssetNotEnabled, Wallet]
}

final case class WalletsServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    entry: WalletEntry,
    accounts: AccountsService,
    walletAssets: WalletAssetsService,
    displayAssets: DisplayAssets
) extends WalletsService,
      WalletsQueries,
      WalletAccess {

  def list: UserIO[Nothing, List[WalletSummary]] =
    ZIO.serviceWithZIO[UserContext](ctx => quill.global(walletsOf(ctx.user)).orDie)

  def create(data: NewWallet): UserIO[Nothing, EnteredWallet] =
    for {
      ctx <- ZIO.service[UserContext]
      id  <- ids.next[WalletId]
      now <- WalletStateClock.now
      wallet = Wallet(id, data.name, data.zone, None, ctx.user, now)
      _ <- quill.inNewWallet(id)(
        insertWallet(wallet).orDie *> insertMember(WalletUser(id, ctx.user, WalletRole.Owner, now)).orDie *> accounts.createSystemAccounts(id)
      )
      entered <- entry.enterAs(ctx, wallet)
    } yield entered

  def enter(id: WalletId): UserIO[WalletNotFound, EnteredWallet] =
    for {
      ctx     <- ZIO.service[UserContext]
      wallet  <- quill.global(memberWallet(ctx.user, id)).orDie.someOrFail(WalletNotFound(id))
      entered <- entry.enterAs(ctx, wallet)
    } yield entered

  def current: WalletIO[Nothing, Wallet] =
    ZIO.serviceWithZIO[WalletContext] { ctx =>
      quill.inWallet(walletById(ctx.wallet))
        .orDie
        .someOrElseZIO(ZIO.dieMessage(s"Current wallet ${ctx.wallet.toLong} is not visible"))
    }

  def update(data: WalletUpdate): WalletIO[NotWalletOwner | DisplayAssetNotEnabled, Wallet] =
    ZIO.serviceWithZIO[WalletContext] { ctx =>
      quill.inWallet(
        for {
          _       <- displayAssets.lockInTransaction
          role    <- roleOf(ctx.user, ctx.wallet).orDie.someOrElseZIO(ZIO.dieMessage(s"Caller is not a member of wallet ${ctx.wallet.toLong}"))
          before  <- walletById(ctx.wallet).orDie.someOrElseZIO(ZIO.dieMessage(s"Current wallet ${ctx.wallet.toLong} is not visible"))
          _       <- ZIO.fromEither(WalletRules.checkRename(role, before.name, data.name))
          enabled <- walletAssets.enabledInTransaction(data.displayAsset.toList)
          _       <- ZIO.foreachDiscard(data.displayAsset)(a => ZIO.fail(DisplayAssetNotEnabled(a)).unless(enabled.contains(a)))
          _       <- updateWalletRow(ctx.wallet, data).orDie
          wallet  <- walletById(ctx.wallet).orDie.someOrElseZIO(ZIO.dieMessage(s"Current wallet ${ctx.wallet.toLong} is not visible"))
        } yield wallet
      )
    }

  def names(ids: List[WalletId]): UIO[Map[WalletId, String]] =
    quill.global(walletNames(ids)).orDie.map(_.map((id, name) => id -> name.value))

  def isMember(user: UserId, wallet: WalletId): UIO[Boolean] =
    quill.global(memberWallet(user, wallet)).orDie.map(_.isDefined)

}

object WalletsServiceLive {
  val layer = ZLayer.fromFunction(WalletsServiceLive.apply)
}
