package online.walletstate.wallets.unsorted.service

import online.walletstate.common.context.WalletIO
import online.walletstate.wallets.api.{EntryId, TransferCandidate, TransferPairs}
import zio.*

final case class TransferPairsLive(unsorted: UnsortedService) extends TransferPairs {

  def soleCandidate(entry: EntryId): WalletIO[Nothing, Option[TransferCandidate]] = unsorted.soleCandidate(entry)

  def merge(candidate: TransferCandidate): WalletIO[Nothing, Boolean] = unsorted.mergeAutomatically(candidate)
}

object TransferPairsLive {
  val layer = ZLayer.fromFunction(TransferPairsLive.apply)
}
