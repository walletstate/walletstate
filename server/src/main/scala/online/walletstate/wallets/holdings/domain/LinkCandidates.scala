package online.walletstate.wallets.holdings.domain

import online.walletstate.wallets.accounts.domain.Account
import online.walletstate.wallets.api.{AccountId, AccountRole, AccountType, AssetId, EntryId}
import online.walletstate.wallets.entries.domain.{Entry, Posting, Total}

import java.math.BigDecimal as JBigDecimal
import java.time.temporal.ChronoUnit
import java.time.{LocalDate, ZoneId}

/** How close an entry is to a part in the order of the candidates: the part's computed net and pay date, in the wallet's zone. */
final case class Closeness(net: JBigDecimal, payDate: LocalDate, zone: ZoneId)

/** The entries that can close a payment part; pure. */
object LinkCandidates {

  val Limit: Int      = 20
  val DaysBefore: Int = 5
  val DaysAfter: Int  = 15

  /**
   * The inflow of an entry that can close a part paid to `payout` in `asset`: its one posting on the payout account, positive and in the asset, while
   * every other posting is in the asset on an `Income` or `Expense` account or on the system `Unsorted` account.
   */
  def inflowOf(entry: Entry, payout: AccountId, asset: AssetId, known: Map[AccountId, Account]): Option[Posting] = {
    def sorted(account: AccountId): Boolean =
      known.get(account).exists(a => a.`type` == AccountType.Income || a.`type` == AccountType.Expense || a.role.contains(AccountRole.Unsorted))

    entry.postings.filter(_.account == payout) match {
      case List(inflow) if inflow.asset == asset && inflow.amount.value.signum > 0 =>
        val others = entry.postings.filterNot(_.account == payout)
        Option.when(others.forall(p => p.asset == asset && sorted(p.account)))(inflow)
      case _ => None
    }
  }

  /**
   * The candidates among `entries`, at most `Limit`: those that are not in `closed`, ordered by how close their inflow is to the computed net, then
   * their date to the pay date, then newest; without `closest` newest first.
   */
  def of(
      entries: List[Entry],
      payout: AccountId,
      asset: AssetId,
      known: Map[AccountId, Account],
      closed: Set[EntryId],
      closest: Option[Closeness]
  ): List[LinkCandidate] = {
    val found = entries.filterNot(e => closed.contains(e.id)).flatMap(e => inflowOf(e, payout, asset, known).map(e -> _))
    val order = found.sortBy { (e, inflow) =>
      val (amount, days) = closest.fold((JBigDecimal.ZERO, 0L)) { c =>
        (inflow.amount.value.bigDecimal.subtract(c.net).abs, math.abs(ChronoUnit.DAYS.between(c.payDate, e.datetime.atZone(c.zone).toLocalDate)))
      }
      (amount, days, -e.datetime.toEpochMilli, -e.id.toLong)
    }
    order.take(Limit).map { (e, inflow) =>
      LinkCandidate(
        e.id,
        e.version,
        e.datetime,
        e.description,
        Total.unchecked(inflow.amount.value),
        e.postings.filterNot(_.account == payout).map(_.account).distinct
      )
    }
  }
}
