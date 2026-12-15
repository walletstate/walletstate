package online.walletstate.wallets.management.service

import online.walletstate.auth.{AuthToken, TokenService}
import online.walletstate.common.context.UserContext
import online.walletstate.wallets.management.domain.Wallet
import zio.*

/** The wallet and the token whose context is now that wallet (same expiry as the caller's token). */
final case class EnteredWallet(wallet: Wallet, token: AuthToken)

/** Makes the caller's session enter a wallet; only after their membership is found or written. */
final case class WalletEntry(tokens: TokenService) {
  def enterAs(ctx: UserContext, wallet: Wallet): UIO[EnteredWallet] =
    tokens.encode(ctx.inWallet(wallet.id)).map(EnteredWallet(wallet, _))
}

object WalletEntry {
  val layer = ZLayer.fromFunction(WalletEntry.apply)
}
