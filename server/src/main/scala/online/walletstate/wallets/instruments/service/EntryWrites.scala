package online.walletstate.wallets.instruments.service

import online.walletstate.common.context.WalletIO
import online.walletstate.wallets.entries.domain.*
import zio.*

/** The write errors of entries that the member can act on. */
type EntryWriteErrors = EntryAccountRetired | EntryAssetNotEnabled | EntryAssetNotSupported | EntrySubjectRetired

object EntryWrites {

  /** The other errors cannot happen for postings built from valid terms. */
  def written[A](io: WalletIO[EntryError, A]): WalletIO[EntryWriteErrors, A] =
    io.catchAll {
      case e: EntryAccountRetired    => ZIO.fail(e)
      case e: EntryAssetNotEnabled   => ZIO.fail(e)
      case e: EntryAssetNotSupported => ZIO.fail(e)
      case e: EntrySubjectRetired    => ZIO.fail(e)
      case other                     => ZIO.die(new IllegalStateException(other.message))
    }
}
