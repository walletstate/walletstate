package online.walletstate.wallets.unsorted.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.paging.{Page, PageRequest}
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.{AccountId, AccountRole, EntryId, EntryRevision, TransferCandidate}
import online.walletstate.wallets.entries.domain.{Entry, EntryData, EntryKey, EntryNotFound, EntryVersionConflict}
import online.walletstate.wallets.entries.service.EntriesService
import online.walletstate.wallets.unsorted.db.UnsortedQueries
import online.walletstate.wallets.unsorted.domain.*
import zio.*

trait UnsortedService {

  def queue(page: PageRequest[EntryKey]): WalletIO[Nothing, Page[Entry]]

  def summary: WalletIO[Nothing, UnsortedSummary]

  def pairs: WalletIO[Nothing, List[PairedEntries]]

  def merge(pair: TransferCandidate): WalletIO[EntryNotFound | EntryVersionConflict | UnsortedPairInvalid, Entry]

  def dismiss(outgoing: EntryId, incoming: EntryId): WalletIO[EntryNotFound | UnsortedPairInvalid, Unit]

  def merges(of: Option[EntryId], page: PageRequest[MergeKey]): WalletIO[Nothing, Page[MergedTransfer]]

  def undo(entry: EntryId, version: Int): WalletIO[UnsortedMergeNotFound | EntryVersionConflict, PairedEntries]

  /** The one partner `entry` has by the automatic rule; none when it has none or several. */
  def soleCandidate(entry: EntryId): WalletIO[Nothing, Option[TransferCandidate]]

  /** Merges the candidate as the author of the context when the automatic rule still holds under the locks of both entries. */
  def mergeAutomatically(candidate: TransferCandidate): WalletIO[Nothing, Boolean]
}

final case class UnsortedServiceLive(quill: WalletStateQuill, accounts: AccountsService, entries: EntriesService)
    extends UnsortedService,
      UnsortedQueries {

  def queue(page: PageRequest[EntryKey]): WalletIO[Nothing, Page[Entry]] =
    quill.inWallet(
      for {
        unsorted <- unsortedAccount
        keys     <- queueKeys(unsorted, page).orDie
        paged = Page.of(keys, page)(identity)
        found <- entries.entriesInTransaction(paged.items.map(_.id))
        byId = found.map(e => e.id -> e).toMap
      } yield paged.copy(items = paged.items.flatMap(k => byId.get(k.id)))
    )

  def summary: WalletIO[Nothing, UnsortedSummary] =
    quill.inWallet(
      for {
        unsorted <- unsortedAccount
        count    <- queueSize(unsorted).orDie
        balances <- unsortedBalances(unsorted).orDie
      } yield UnsortedSummary(count.toInt, balances)
    )

  def pairs: WalletIO[Nothing, List[PairedEntries]] =
    quill.inWallet(
      for {
        unsorted <- unsortedAccount
        found    <- collectPairs(unsorted, 0, Nil)
      } yield found.map(p => PairedEntries(p.outgoing.entry, p.incoming.entry))
    )

  def merge(pair: TransferCandidate): WalletIO[EntryNotFound | EntryVersionConflict | UnsortedPairInvalid, Entry] =
    quill.inWallet(mergeLocked(pair, automatic = false))

  def dismiss(outgoing: EntryId, incoming: EntryId): WalletIO[EntryNotFound | UnsortedPairInvalid, Unit] =
    quill.inWallet[WalletContext, EntryNotFound | UnsortedPairInvalid, Unit](
      for {
        ctx      <- ZIO.service[WalletContext]
        loaded   <- ZIO.foreach(List(outgoing, incoming).distinct.sortBy(identity))(entries.lockCurrentInTransaction)
        unsorted <- unsortedAccount
        halves   <- halvesOf(loaded, unsorted)
        _        <- pairOf(halves, outgoing, incoming)
        _        <- insertDismissal(UnsortedDismissal(ctx.wallet, outgoing, incoming)).orDie
      } yield ()
    )

  def merges(of: Option[EntryId], page: PageRequest[MergeKey]): WalletIO[Nothing, Page[MergedTransfer]] =
    quill.inWallet(
      for {
        rows <- mergePage(of, page).orDie
        paged = Page.of(rows, page)(m => MergeKey(m.mergedAt, m.entryId))
        found <- entries.entriesInTransaction(paged.items.map(_.entryId))
        byId = found.map(e => e.id -> e).toMap
      } yield paged.copy(items = paged.items.flatMap(m => byId.get(m.entryId).map(MergedTransfer(_, m))))
    )

  def undo(entry: EntryId, version: Int): WalletIO[UnsortedMergeNotFound | EntryVersionConflict, PairedEntries] =
    quill.inWallet[WalletContext, UnsortedMergeNotFound | EntryVersionConflict, PairedEntries](
      for {
        ctx     <- ZIO.service[WalletContext]
        _       <- mergeOf(entry).orDie.someOrFail(UnsortedMergeNotFound(entry))
        current <- entries
          .lockedInTransaction(entry, version)
          .mapError[UnsortedMergeNotFound | EntryVersionConflict] {
            case _: EntryNotFound               => UnsortedMergeNotFound(entry)
            case conflict: EntryVersionConflict => conflict
          }
        merge    <- mergeOf(entry).orDie.someOrFail(UnsortedMergeNotFound(entry))
        kept     <- snapshot(entry, merge.entryVersion)
        absorbed <- snapshot(merge.absorbedId, merge.absorbedVersion)
        outgoing <- entries.replaceUncheckedInTransaction(entry, current.version, dataOf(kept)).orDieWith(e => new IllegalStateException(e.message))
        incoming <- entries.restoreInTransaction(merge.absorbedId, dataOf(absorbed)).orDieWith(e => new IllegalStateException(e.message))
        _        <- deleteMerge(entry).orDie
        _        <- insertDismissal(UnsortedDismissal(ctx.wallet, entry, merge.absorbedId)).orDie
      } yield PairedEntries(outgoing, incoming)
    )

  def soleCandidate(entry: EntryId): WalletIO[Nothing, Option[TransferCandidate]] =
    quill.inWallet(
      for {
        found <- entries.entriesInTransaction(List(entry))
        pair  <- ZIO.foreach(found.headOption)(automaticPair).map(_.flatten)
      } yield pair.map(p =>
        TransferCandidate(
          EntryRevision(p.outgoing.entry.id, p.outgoing.entry.version),
          EntryRevision(p.incoming.entry.id, p.incoming.entry.version)
        )
      )
    )

  def mergeAutomatically(candidate: TransferCandidate): WalletIO[Nothing, Boolean] =
    quill.inWallet(mergeLocked(candidate, automatic = true)).as(true).catchAll(_ => ZIO.succeed(false))

  private val unsortedAccount: UIO[AccountId] = accounts.systemAccountInTransaction(AccountRole.Unsorted)

  private def dataOf(e: Entry): EntryData = EntryData(e.datetime, e.description, e.kind, e.tags, e.postings)

  private def snapshot(id: EntryId, version: Int): UIO[Entry] =
    entries.versionInTransaction(
      id,
      version
    ).someOrElseZIO(ZIO.die(new IllegalStateException(s"Version $version of entry ${id.toLong} is not in its history")))

  // The entries as halves: with the types of their accounts and whether they are merged transfers; the ones that are not halves are left out.
  private def halvesOf(found: List[Entry], unsorted: AccountId): UIO[List[Half]] =
    for {
      known  <- accounts.accountsInTransaction(found.flatMap(_.postings.map(_.account)).distinct)
      merged <- mergedAmong(found.map(_.id)).orDie
      types = known.map(a => a.id -> a.`type`).toMap
    } yield found.flatMap(e => TransferPair.half(e, unsorted, types, merged.contains(e.id)))

  private def pairOf(halves: List[Half], outgoing: EntryId, incoming: EntryId): IO[UnsortedPairInvalid, Pair] =
    ZIO.fromOption(for {
      o <- halves.find(_.entry.id == outgoing)
      i <- halves.find(_.entry.id == incoming)
      p <- TransferPair.ordered(o, i)
    } yield p).orElseFail(UnsortedPairInvalid(outgoing, incoming))

  // Pairs the join found, in its order, until `PairLimit` of them are real pairs: the join narrows down, the domain decides.
  private def collectPairs(unsorted: AccountId, offset: Int, found: List[Pair]): UIO[List[Pair]] =
    pairRows(unsorted, TransferPair.ProposedWindow.getSeconds, UnsortedServiceLive.Batch, offset).orDie.flatMap { rows =>
      for {
        loaded <- entries.entriesInTransaction(rows.flatMap(r => List(r.outgoing, r.incoming)).distinct)
        halves <- halvesOf(loaded, unsorted)
        byId  = halves.map(h => h.entry.id -> h).toMap
        valid = rows.flatMap(r =>
          for {
            o <- byId.get(r.outgoing)
            i <- byId.get(r.incoming)
            p <- TransferPair.ordered(o, i)
            if TransferPair.within(p, TransferPair.ProposedWindow)
          } yield p
        )
        all = found ++ valid
        result <-
          if (all.size >= UnsortedServiceLive.PairLimit || rows.size < UnsortedServiceLive.Batch) ZIO.succeed(all.take(UnsortedServiceLive.PairLimit))
          else collectPairs(unsorted, offset + UnsortedServiceLive.Batch, all)
      } yield result
    }

  // Locks both entries in id order, so that two merges that share an entry cannot wait for each other.
  private def lockedPair(pair: TransferCandidate): IO[EntryNotFound | EntryVersionConflict | UnsortedPairInvalid, (Entry, Entry)] =
    if (pair.outgoing.entry == pair.incoming.entry) ZIO.fail(UnsortedPairInvalid(pair.outgoing.entry, pair.incoming.entry))
    else
      ZIO.foreach(List(pair.outgoing, pair.incoming).sortBy(_.entry))(r => entries.lockedInTransaction(r.entry, r.version)).map { locked =>
        (locked.find(_.id == pair.outgoing.entry).get, locked.find(_.id == pair.incoming.entry).get)
      }

  private def mergeLocked(
      pair: TransferCandidate,
      automatic: Boolean
  ): ZIO[WalletContext, EntryNotFound | EntryVersionConflict | UnsortedPairInvalid, Entry] =
    for {
      ctx      <- ZIO.service[WalletContext]
      locked   <- lockedPair(pair)
      unsorted <- unsortedAccount
      halves   <- halvesOf(List(locked._1, locked._2), unsorted)
      both     <- pairOf(halves, locked._1.id, locked._2.id)
      _        <- ZIO.when(automatic)(requireAutomatic(both))
      now      <- WalletStateClock.now
      merged   <- entries
        .replaceUncheckedInTransaction(locked._1.id, locked._1.version, TransferPair.merged(both))
        .orDieWith(e => new IllegalStateException(e.message))
      _ <- entries.deleteInTransaction(locked._2.id, locked._2.version).orDieWith(e => new IllegalStateException(e.message))
      _ <- insertMerge(EntryMerge(ctx.wallet, locked._1.id, locked._2.id, locked._1.version, locked._2.version, automatic, ctx.user, now)).orDie
    } yield merged

  // The automatic rule again, now that both entries are locked.
  private def requireAutomatic(pair: Pair): IO[UnsortedPairInvalid, Unit] =
    automaticPair(pair.outgoing.entry).flatMap(found =>
      ZIO.fail(UnsortedPairInvalid(pair.outgoing.entry.id, pair.incoming.entry.id)).unless(found.exists(_.ids == pair.ids)).unit
    )

  // The pair the entry makes by the automatic rule: it is a half, they are the only two within the window that make a pair with each other (a
  // dismissed pair counts as a partner), they are untouched and their own pair is not dismissed.
  private def automaticPair(entry: Entry): UIO[Option[Pair]] =
    for {
      unsorted <- unsortedAccount
      own      <- halvesOf(List(entry), unsorted)
      found    <- own.headOption match {
        case None       => ZIO.none
        case Some(half) =>
          closePartners(half, unsorted).flatMap {
            case List(only) =>
              val other = if (only.outgoing.entry.id == entry.id) only.incoming else only.outgoing
              for {
                back      <- closePartners(other, unsorted)
                dismissed <- dismissalsAmong(List(only.outgoing.entry.id, only.incoming.entry.id)).orDie
                isDismissed = dismissed.exists(d => (d.outgoingId, d.incomingId) == only.ids)
              } yield Option.when(back.size == 1 && TransferPair.untouched(only) && !isDismissed)(only)
            case _ => ZIO.none
          }
      }
    } yield found

  private def closePartners(half: Half, unsorted: AccountId): UIO[List[Pair]] =
    for {
      ids    <- neighbourIds(half.entry.id, unsorted, TransferPair.AutomaticWindow.getSeconds).orDie
      loaded <- entries.entriesInTransaction(ids)
      halves <- halvesOf(loaded, unsorted)
    } yield TransferPair.partners(half, halves, TransferPair.AutomaticWindow)
}

object UnsortedServiceLive {
  val layer = ZLayer.fromFunction(UnsortedServiceLive.apply)

  val PairLimit: Int = 50

  private val Batch: Int = 200
}
