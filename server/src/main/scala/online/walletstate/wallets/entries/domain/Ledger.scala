package online.walletstate.wallets.entries.domain

import online.walletstate.common.values.Tags
import online.walletstate.wallets.api.{AccountId, AccountRef, Amount, AssetId, DraftProblem, EntryKind, Imbalance}
import online.walletstate.wallets.api.SubjectId

/** The fee of a transfer or an exchange, charged on top of the amount in the asset leaving the `from` account. */
final case class Fee(category: AccountId, amount: PositiveAmount)

final case class Leg(account: AccountId, asset: AssetId, amount: PositiveAmount)

sealed trait SimpleForm {
  def kind: EntryKind
}

object SimpleForm {
  final case class Spending(account: AccountId, category: AccountId, asset: AssetId, amount: PositiveAmount, subject: Option[SubjectId])
      extends SimpleForm {
    val kind: EntryKind = EntryKind.Spending
  }

  final case class Income(account: AccountId, category: AccountId, asset: AssetId, amount: PositiveAmount, subject: Option[SubjectId])
      extends SimpleForm {
    val kind: EntryKind = EntryKind.Income
  }

  final case class Transfer(
      from: AccountId,
      to: AccountId,
      asset: AssetId,
      amount: PositiveAmount,
      fee: Option[Fee],
      subject: Option[SubjectId]
  ) extends SimpleForm {
    val kind: EntryKind = EntryKind.Transfer
  }

  final case class Exchange(from: Leg, to: Leg, fee: Option[Fee], subject: Option[SubjectId]) extends SimpleForm {
    val kind: EntryKind = EntryKind.Exchange
  }
}

/** Pure ledger rules. */
object Ledger {

  val MinPostings: Int = 2
  val MaxPostings: Int = 100

  /** The assets whose postings do not sum to zero, in order of first appearance; empty when the entry is balanced. */
  def imbalances(postings: List[Posting]): List[Imbalance] = {
    val sums = postings.groupMapReduce(_.asset)(_.amount.value)(add)
    postings.map(_.asset).distinct.flatMap(a => sums.get(a).filter(_.signum != 0).map(s => Imbalance(a, Amount.unchecked(s))))
  }

  /** Exact addition: Scala's `+` rounds to 34 digits, amounts may have 38. */
  def add(a: BigDecimal, b: BigDecimal): BigDecimal = BigDecimal(a.bigDecimal.add(b.bigDecimal))

  def sum(values: Iterable[BigDecimal]): BigDecimal = values.foldLeft(BigDecimal(0))(add)

  private def posting(account: AccountId, asset: AssetId, amount: BigDecimal, subject: Option[SubjectId] = None): Posting =
    Posting(account, asset, Amount.unchecked(amount), subject, Tags.empty)

  /**
   * The postings of a simple form, the fee charged on top; an exchange passes through the `conversion` account. The form's subject goes on the
   * category of a spending or an income, and on the from, to and fee postings of a transfer or an exchange, never on the conversion legs.
   */
  def postings(form: SimpleForm, conversion: AccountId): List[Posting] = form match {
    case SimpleForm.Spending(account, category, asset, amount, subject) =>
      List(posting(account, asset, -amount.value), posting(category, asset, amount.value, subject))
    case SimpleForm.Income(account, category, asset, amount, subject) =>
      List(posting(category, asset, -amount.value, subject), posting(account, asset, amount.value))
    case SimpleForm.Transfer(from, to, asset, amount, fee, subject) =>
      val charged = fee.fold(BigDecimal(0))(_.amount.value)
      List(posting(from, asset, -add(amount.value, charged), subject), posting(to, asset, amount.value, subject)) ++
        fee.map(f => posting(f.category, asset, f.amount.value, subject))
    case SimpleForm.Exchange(from, to, fee, subject) =>
      val charged = fee.fold(BigDecimal(0))(_.amount.value)
      List(
        posting(from.account, from.asset, -add(from.amount.value, charged), subject),
        posting(conversion, from.asset, from.amount.value),
        posting(conversion, to.asset, -to.amount.value),
        posting(to.account, to.asset, to.amount.value, subject)
      ) ++ fee.map(f => posting(f.category, from.asset, f.amount.value, subject))
  }

  /** The (account, asset) pairs that must pass the active, enabled and supported checks: those not already in the version being replaced. */
  def references(previous: Option[Entry], postings: List[Posting]): List[(AccountId, AssetId)] = {
    val before = previous.toList.flatMap(_.postings).map(p => (p.account, p.asset)).toSet
    postings.map(p => (p.account, p.asset)).distinct.filterNot(before.contains)
  }

  /**
   * What is wrong with the (account, asset) pairs: missing accounts, then assets not enabled in the wallet, then assets the account does not support,
   * then retired accounts, each in the order of `pairs`. Writes refuse with the first, drafts report all.
   */
  def referenceProblems(pairs: List[(AccountId, AssetId)], accounts: Map[AccountId, AccountRef], enabled: Set[AssetId]): List[DraftProblem] = {
    val present = pairs.filter((a, _) => accounts.contains(a))
    (pairs.filterNot((a, _) => accounts.contains(a)).map((a, _) => DraftProblem.AccountMissing(a)) ++
      pairs.filterNot((_, s) => enabled.contains(s)).map((_, s) => DraftProblem.AssetNotEnabled(s)) ++
      present
        .filter((a, s) => accounts(a).supportedAssets.nonEmpty && !accounts(a).supportedAssets.contains(s))
        .map((a, s) => DraftProblem.AssetNotSupported(a, s)) ++
      present.filterNot((a, _) => accounts(a).isActive).map((a, _) => DraftProblem.AccountRetired(a))).distinct
  }

  /** The subjects that must pass the existing and active checks: those not already on a posting of the version being replaced. */
  def subjectReferences(previous: Option[Entry], postings: List[Posting]): List[SubjectId] = {
    val before = previous.toList.flatMap(_.postings).flatMap(_.subject).toSet
    postings.flatMap(_.subject).distinct.filterNot(before.contains)
  }
}
