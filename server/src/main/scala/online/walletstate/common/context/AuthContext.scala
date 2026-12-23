package online.walletstate.common.context

import online.walletstate.common.ids.{UserId, WalletId}
import zio.ZIO

import java.time.Instant

enum TokenType {

  /**
   * `Mcp` and `McpAdmin` are the 60-second loopback tokens of an MCP tool call: `Mcp` carries a wallet and `user` and `admin` routes refuse it,
   * `McpAdmin` carries none and only `admin` routes accept it.
   */
  case Cookie, Bearer, Mcp, McpAdmin
}

sealed trait AuthContext {
  def user: UserId
  def tokenType: TokenType
  def expiresAt: Instant

  /** When the token was issued; a context built only to be encoded gets a new `iat` anyway. */
  def issuedAt: Instant
}

/** `wallet`: the wallet a wallet token also carries; user routes report it but never act on it. */
final case class UserContext(
    user: UserId,
    tokenType: TokenType,
    expiresAt: Instant,
    issuedAt: Instant,
    wallet: Option[WalletId] = None
) extends AuthContext {
  def inWallet(wallet: WalletId): WalletContext = WalletContext(user, wallet, tokenType, expiresAt, issuedAt)
}

final case class WalletContext(user: UserId, wallet: WalletId, tokenType: TokenType, expiresAt: Instant, issuedAt: Instant)
    extends AuthContext {
  def userContext: UserContext = UserContext(user, tokenType, expiresAt, issuedAt, Some(wallet))
}

object WalletContext {

  /** A context for work the server does on its own for a member (a webhook's automatic commit); its token fields are never encoded. */
  def internal(user: UserId, wallet: WalletId, now: Instant): WalletContext = WalletContext(user, wallet, TokenType.Cookie, now, now)
}

type UserIO[+E, +A]   = ZIO[UserContext, E, A]
type WalletIO[+E, +A] = ZIO[WalletContext, E, A]
