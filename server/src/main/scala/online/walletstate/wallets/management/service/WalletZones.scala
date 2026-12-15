package online.walletstate.wallets.management.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.values.Zone
import online.walletstate.wallets.management.db.WalletsQueries
import zio.*

/** The zone of the current wallet, as the services that compute local dates need it. */
trait WalletZones {

  /** The current wallet's zone. Opens no transaction: it must run inside the caller's wallet transaction. */
  def inTransaction: WalletIO[Nothing, Zone]
}

final case class WalletZonesLive(quill: WalletStateQuill) extends WalletZones, WalletsQueries {
  def inTransaction: WalletIO[Nothing, Zone] =
    ZIO.serviceWithZIO[WalletContext] { ctx =>
      walletById(ctx.wallet).orDie.someOrElseZIO(ZIO.dieMessage(s"Current wallet ${ctx.wallet.toLong} is not visible")).map(_.zone)
    }
}

object WalletZonesLive {
  val layer = ZLayer.fromFunction(WalletZonesLive.apply)
}
