package online.walletstate.common.http

import online.walletstate.common.context.{UserContext, WalletContext}
import zio.http.*

/** A module's routes by auth level; mixing in the module's endpoints tells the server what to document. */
trait WalletStateRoutes extends WalletStateEndpoints {
  def publicRoutes: Routes[Any, Response]           = Routes.empty
  def userRoutes: Routes[UserContext, Response]     = Routes.empty
  def adminRoutes: Routes[UserContext, Response]    = Routes.empty
  def walletRoutes: Routes[WalletContext, Response] = Routes.empty
}
