package online.walletstate.wallets.entries.db

import online.walletstate.wallets.api.{AccountId, AccountType, Amount, AssetId, EntryDescription, EntryId, EntryKind}
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.values.{Tag, TagKey, TagValue, Tags}

import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.api.SubjectId
import zio.json.{DeriveJsonCodec, JsonCodec}

import java.time.{Instant, LocalDate}

/** The `entries` row: the header of an entry; its postings live in `postings`. */
final case class EntryRow(
    walletId: WalletId,
    id: EntryId,
    version: Int,
    datetime: Instant,
    description: Option[EntryDescription],
    kind: Option[EntryKind],
    tags: Tags,
    updatedBy: UserId,
    updatedAt: Instant
) {
  def toEntry(postings: List[PostingRow]): Entry =
    Entry(id, walletId, version, datetime, description, kind, tags, updatedBy, updatedAt, postings.sortBy(_.idx).map(_.toPosting))
}

object EntryRow {
  def of(e: Entry): EntryRow = EntryRow(e.walletId, e.id, e.version, e.datetime, e.description, e.kind, e.tags, e.updatedBy, e.updatedAt)
}

/** The `postings` row: a posting at its position, with the entry's datetime kept for balances at an instant. */
final case class PostingRow(
    walletId: WalletId,
    entryId: EntryId,
    idx: Int,
    datetime: Instant,
    accountId: AccountId,
    assetId: AssetId,
    amount: Amount,
    subjectId: Option[SubjectId],
    tags: Tags
) {
  def toPosting: Posting = Posting(accountId, assetId, amount, subjectId, tags)
}

object PostingRow {
  def of(e: Entry): List[PostingRow] =
    e.postings.zipWithIndex.map((p, i) => PostingRow(e.walletId, e.id, i, e.datetime, p.account, p.asset, p.amount, p.subject, p.tags))
}

/** The `entry_versions` row: a superseded version as a snapshot, or a deletion marker without one. */
final case class EntryVersionRow(
    walletId: WalletId,
    entryId: EntryId,
    version: Int,
    deleted: Boolean,
    snapshot: Option[EntrySnapshot],
    updatedBy: UserId,
    updatedAt: Instant
) {
  def toVersion: EntryVersion =
    EntryVersion(version, snapshot.map(_.toEntry(walletId, entryId, version, updatedBy, updatedAt)), updatedBy, updatedAt)
}

object EntryVersionRow {
  def superseded(e: Entry): EntryVersionRow =
    EntryVersionRow(e.walletId, e.id, e.version, deleted = false, Some(EntrySnapshot.of(e)), e.updatedBy, e.updatedAt)

  def marker(wallet: WalletId, id: EntryId, version: Int, by: UserId, at: Instant): EntryVersionRow =
    EntryVersionRow(wallet, id, version, deleted = true, None, by, at)
}

final case class PostingSnapshot(account: Long, asset: Long, amount: String, subject: Option[Long], tags: Map[String, String])

/** The header and postings of a version as stored in `entry_versions.snapshot`; plain values, so history reads do not depend on domain types. */
final case class EntrySnapshot(
    datetime: Instant,
    description: Option[String],
    kind: Option[String],
    tags: Map[String, String],
    postings: List[PostingSnapshot]
) {
  def toEntry(wallet: WalletId, id: EntryId, version: Int, updatedBy: UserId, updatedAt: Instant): Entry = {
    def stored[A](raw: String, value: Option[A]): A = value.getOrElse(throw new IllegalStateException(s"Invalid stored value $raw"))
    def tagsOf(m: Map[String, String]): Tags        =
      Tags.of(m.map((k, v) => Tag(stored(k, TagKey.from(k)), stored(v, TagValue.from(v)))))
    Entry(
      id,
      wallet,
      version,
      datetime,
      description.map(d => stored(d, EntryDescription.from(d))),
      kind.map(k => stored(k, EntryKind.constraint.validate(k).toOption)),
      tagsOf(tags),
      updatedBy,
      updatedAt,
      postings.map(p =>
        Posting(
          AccountId.fromLong(p.account),
          AssetId.fromLong(p.asset),
          stored(p.amount, Amount.from(p.amount)),
          p.subject.map(SubjectId.fromLong),
          tagsOf(p.tags)
        )
      )
    )
  }
}

object EntrySnapshot {
  def of(e: Entry): EntrySnapshot = {
    def tagMap(t: Tags): Map[String, String] = {
      import Tags.toList
      t.toList.map(tag => TagKey.value(tag.key) -> TagValue.value(tag.value)).toMap
    }
    EntrySnapshot(
      e.datetime,
      e.description.map(_.value),
      e.kind.map(_.toString),
      tagMap(e.tags),
      e.postings.map(p =>
        PostingSnapshot(p.account.toLong, p.asset.toLong, p.amount.value.bigDecimal.toPlainString, p.subject.map(_.toLong), tagMap(p.tags))
      )
    )
  }

  given JsonCodec[PostingSnapshot] = DeriveJsonCodec.gen[PostingSnapshot]
  given JsonCodec[EntrySnapshot]   = DeriveJsonCodec.gen[EntrySnapshot]
}

/** One register line: a posting of the account with the running balance, before the other accounts of its entry are attached. */
final case class RegisterRecord(
    entryId: EntryId,
    idx: Int,
    datetime: Instant,
    assetId: AssetId,
    amount: Amount,
    subjectId: Option[SubjectId],
    tags: Tags,
    balance: Total,
    version: Int,
    description: Option[EntryDescription],
    kind: Option[EntryKind],
    entryTags: Tags
) {
  def toRow(others: List[AccountId]): RegisterRow =
    RegisterRow(entryId, version, datetime, description, kind, idx, assetId, amount, subjectId, tags, entryTags, others, balance)
}

/** A sum of one account's postings in one asset. */
final case class BalanceRow(accountId: AccountId, assetId: AssetId, amount: Amount)

/** A sum of the counted postings on one category in one asset on one local day. */
final case class CategoryDayRow(accountId: AccountId, assetId: AssetId, day: LocalDate, amount: Amount)

/** A sum of one entry's postings on an account in one asset on one local day. */
final case class EntryDayRow(entryId: EntryId, assetId: AssetId, day: LocalDate, amount: Amount)

/** A sum of the counted postings on the accounts of one type in one asset on one local day. */
final case class FlowDayRow(accountType: AccountType, assetId: AssetId, day: LocalDate, amount: Amount)

/** The change of the balances in one asset on one local day. */
final case class AssetDayRow(day: LocalDate, assetId: AssetId, amount: Amount)

/** A posting of the register's account with the running balance in its asset: the result of the window query the register is typed on top of. */
final case class WindowedPosting(
    walletId: WalletId,
    entryId: EntryId,
    idx: Int,
    datetime: Instant,
    assetId: AssetId,
    amount: Amount,
    subjectId: Option[SubjectId],
    tags: Tags,
    balance: Total
)

/** The columns of `accounts` the ledger queries read: whether a posting is on a category. */
final case class AccountTypeRef(walletId: WalletId, id: AccountId, `type`: AccountType)

/** The types of the accounts that are categories. */
val CategoryTypes: Seq[String] = Seq(AccountType.Income.toString, AccountType.Expense.toString)

/** The types of the accounts that hold value: their balances are the net worth. */
val BalanceTypes: Seq[String] = Seq(AccountType.Asset.toString, AccountType.Liability.toString)

/** A counted posting with the account of its sum: the result of the lateral query the totals by account are summed from. */
final case class AccountedFact(
    source: AccountSource,
    accountId: Option[AccountId],
    accountType: AccountType,
    assetId: AssetId,
    datetime: Instant,
    amount: Amount
)

/** A sum of the counted postings of one account of a sum in one asset. */
final case class AccountSumRow(source: AccountSource, accountId: Option[AccountId], accountType: AccountType, assetId: AssetId, amount: Amount)

/** The same per local day. */
final case class AccountDaySumRow(
    source: AccountSource,
    accountId: Option[AccountId],
    accountType: AccountType,
    assetId: AssetId,
    day: LocalDate,
    amount: Amount
)

/** A sum of the counted postings of one subject (or none) in one asset. */
final case class SubjectSumRow(subjectId: Option[SubjectId], accountType: AccountType, assetId: AssetId, amount: Amount)

/** The same per local day. */
final case class SubjectDaySumRow(subjectId: Option[SubjectId], accountType: AccountType, assetId: AssetId, day: LocalDate, amount: Amount)
