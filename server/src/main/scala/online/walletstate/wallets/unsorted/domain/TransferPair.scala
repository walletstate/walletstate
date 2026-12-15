package online.walletstate.wallets.unsorted.domain

import online.walletstate.common.values.Tags
import online.walletstate.wallets.api.{AccountId, AccountType, EntryId, EntryKind}
import online.walletstate.wallets.entries.domain.{Entry, EntryData, Ledger, Posting}

import java.time.Duration

final case class Half(entry: Entry, unsorted: Posting, rest: List[Posting], held: Set[AccountId]) {
  def isOutgoing: Boolean = unsorted.amount.value.signum > 0
}

final case class Pair(outgoing: Half, incoming: Half) {
  def ids: (EntryId, EntryId) = (outgoing.entry.id, incoming.entry.id)

  def apart: Duration = Duration.between(outgoing.entry.datetime, incoming.entry.datetime).abs
}

object TransferPair {

  /** At most this many postings in two halves, two on `Unsorted` among them, so that the merged entry has at most `Ledger.MaxPostings`. */
  val MaxPostings: Int = Ledger.MaxPostings + 2

  /** Halves this close are merged without a member. */
  val AutomaticWindow: Duration = Duration.ofMinutes(10)

  /** Halves this close are proposed to a member. */
  val ProposedWindow: Duration = Duration.ofHours(72)

  /**
   * The entry as a half: exactly one posting on `unsorted` and at least one on an `Asset` or `Liability` account, and not a merged transfer. `types`
   * holds the type of every account of the entry.
   */
  def half(entry: Entry, unsorted: AccountId, types: Map[AccountId, AccountType], merged: Boolean): Option[Half] = {
    val (onUnsorted, rest) = entry.postings.partition(_.account == unsorted)
    val held               = rest.map(_.account).filter(a => types.get(a).exists(isHeld)).toSet
    onUnsorted match {
      case List(only) if held.nonEmpty && !merged => Some(Half(entry, only, rest, held))
      case _                                      => None
    }
  }

  private def isHeld(t: AccountType): Boolean = t == AccountType.Asset || t == AccountType.Liability

  /** The two halves as a pair, whichever order they are given in; the half with the positive `Unsorted` amount is the outgoing one. */
  def pair(a: Half, b: Half): Option[Pair] =
    if (a.isOutgoing) ordered(a, b) else ordered(b, a)

  /** The halves as a pair with `outgoing` the outgoing one; none when they are not a pair or the roles are the other way round. */
  def ordered(outgoing: Half, incoming: Half): Option[Pair] =
    Option.when(
      outgoing.entry.id != incoming.entry.id &&
        outgoing.isOutgoing && !incoming.isOutgoing &&
        outgoing.unsorted.asset == incoming.unsorted.asset &&
        Ledger.add(outgoing.unsorted.amount.value, incoming.unsorted.amount.value).signum == 0 &&
        outgoing.held.intersect(incoming.held).isEmpty &&
        outgoing.entry.postings.size + incoming.entry.postings.size <= MaxPostings
    )(Pair(outgoing, incoming))

  def within(pair: Pair, window: Duration): Boolean = pair.apart.compareTo(window) <= 0

  /** The pairs `half` makes with the halves of `among` that are at most `window` away; dismissed pairs are pairs too. */
  def partners(half: Half, among: List[Half], window: Duration): List[Pair] =
    among.flatMap(pair(half, _)).filter(within(_, window))

  /** Both halves are untouched since they were written, which for an imported entry means they are what the import wrote. */
  def untouched(pair: Pair): Boolean = pair.outgoing.entry.version == 1 && pair.incoming.entry.version == 1

  /**
   * The merged transfer: the outgoing entry's date and description (the incoming one's when it has none), the tags of both with the outgoing value
   * for a shared key, and the postings of both without the two on `Unsorted`.
   */
  def merged(pair: Pair): EntryData = {
    import Tags.toList
    val out    = pair.outgoing.entry
    val in     = pair.incoming.entry
    val kept   = out.tags.toList
    val keys   = kept.map(_.key).toSet
    val joined = (kept ++ in.tags.toList.filterNot(t => keys.contains(t.key))).take(Tags.Max)
    EntryData(
      out.datetime,
      out.description.orElse(in.description),
      Some(EntryKind.Transfer),
      Tags.of(joined),
      pair.outgoing.rest ++ pair.incoming.rest
    )
  }
}
