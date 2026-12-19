package online.walletstate.wallets.entries.domain

import online.walletstate.wallets.api.{AccountId, AccountType, Amount, AssetId, EntryDescription, EntryId, EntryKind}
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.paging.{CursorKey, Page}
import online.walletstate.common.values.{Tag, Tags}

import online.walletstate.wallets.api.SubjectId
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant
final case class Posting(account: AccountId, asset: AssetId, amount: Amount, subject: Option[SubjectId], tags: Tags)

/** `walletId` is internal and never leaves the server. */
final case class Entry(
    id: EntryId,
    walletId: WalletId,
    version: Int,
    datetime: Instant,
    description: Option[EntryDescription],
    kind: Option[EntryKind],
    tags: Tags,
    updatedBy: UserId,
    updatedAt: Instant,
    postings: List[Posting]
)

/** A create or update body that passed validation. */
final case class EntryData(
    datetime: Instant,
    description: Option[EntryDescription],
    kind: Option[EntryKind],
    tags: Tags,
    postings: List[Posting]
)

/** A simple-form body that passed validation. */
final case class SimpleEntryData(datetime: Instant, description: Option[EntryDescription], tags: Tags, form: SimpleForm)

/** An entry as it was at `version`: `entry` is empty for a deletion marker. */
final case class EntryVersion(version: Int, entry: Option[Entry], updatedBy: UserId, updatedAt: Instant) {
  def deleted: Boolean = entry.isEmpty
}

final case class PostingView(account: AccountId, asset: AssetId, amount: Amount, subject: Option[SubjectId], tags: List[Tag])

object PostingView {
  import Tags.toList

  def of(p: Posting): PostingView = PostingView(p.account, p.asset, p.amount, p.subject, p.tags.toList)

  given Schema[PostingView] = DeriveSchema.gen[PostingView]
}

final case class EntryView(
    id: EntryId,
    version: Int,
    datetime: Instant,
    description: Option[EntryDescription],
    kind: Option[EntryKind],
    tags: List[Tag],
    updatedBy: UserId,
    updatedAt: Instant,
    postings: List[PostingView]
)

object EntryView {
  import Tags.toList

  def of(e: Entry): EntryView =
    EntryView(e.id, e.version, e.datetime, e.description, e.kind, e.tags.toList, e.updatedBy, e.updatedAt, e.postings.map(PostingView.of))

  given Schema[EntryView]       = DeriveSchema.gen[EntryView]
  given Schema[Page[EntryView]] = Page.schema[EntryView]("EntryPage")
}

/** `entry` is empty for a deletion marker. */
final case class EntryVersionView(version: Int, deleted: Boolean, entry: Option[EntryView], updatedBy: UserId, updatedAt: Instant)

object EntryVersionView {
  def of(v: EntryVersion): EntryVersionView = EntryVersionView(v.version, v.deleted, v.entry.map(EntryView.of), v.updatedBy, v.updatedAt)

  given Schema[EntryVersionView] = DeriveSchema.gen[EntryVersionView]
}

/** The balance of an account in an asset; zero sums are never listed. */
final case class AccountBalance(account: AccountId, asset: AssetId, amount: Amount)

object AccountBalance {
  given Schema[AccountBalance] = DeriveSchema.gen[AccountBalance]
}

/** The balance of an account in an asset at the end of a local day on which it changed. */
final case class DailyBalance(day: java.time.LocalDate, balance: Total)

/** The balance of one account in an asset at the end of a local day on which it changed. */
final case class AccountDailyBalance(account: AccountId, day: java.time.LocalDate, balance: Total)

/** The sum of the counted postings on an `Income` or `Expense` account in an asset, in the ledger's sign. */
final case class CategoryTotal(category: AccountId, asset: AssetId, amount: Total)

/** The sum of the counted postings on a category in an asset on a local day. */
final case class CategoryDayTotal(category: AccountId, asset: AssetId, day: java.time.LocalDate, amount: Total)

/** The sum of the counted postings on the accounts of one type in an asset on a local day, in the ledger's sign. */
final case class FlowDayTotal(accountType: AccountType, asset: AssetId, day: java.time.LocalDate, amount: Total)

/** The change of the balances in an asset on a local day. */
final case class AssetDayChange(day: java.time.LocalDate, asset: AssetId, amount: Total)

/** One posting of an account's register with the account's balance in its asset right after it. */
final case class RegisterRow(
    entry: EntryId,
    version: Int,
    datetime: Instant,
    description: Option[EntryDescription],
    kind: Option[EntryKind],
    idx: Int,
    asset: AssetId,
    amount: Amount,
    subject: Option[SubjectId],
    tags: Tags,
    entryTags: Tags,
    otherAccounts: List[AccountId],
    balance: Total
)

final case class RegisterRowView(
    entry: EntryId,
    version: Int,
    datetime: Instant,
    description: Option[EntryDescription],
    kind: Option[EntryKind],
    idx: Int,
    asset: AssetId,
    amount: Amount,
    subject: Option[SubjectId],
    tags: List[Tag],
    entryTags: List[Tag],
    otherAccounts: List[AccountId],
    balance: Total
)

object RegisterRowView {
  import Tags.toList

  def of(r: RegisterRow): RegisterRowView =
    RegisterRowView(
      r.entry,
      r.version,
      r.datetime,
      r.description,
      r.kind,
      r.idx,
      r.asset,
      r.amount,
      r.subject,
      r.tags.toList,
      r.entryTags.toList,
      r.otherAccounts,
      r.balance
    )

  given Schema[RegisterRowView]       = DeriveSchema.gen[RegisterRowView]
  given Schema[Page[RegisterRowView]] = Page.schema[RegisterRowView]("RegisterPage")
}

/** Which entries with an inflow to an account are wanted: those dated within a window, or those found by their description or inflow. */
enum InflowScope {
  case Between(from: Instant, until: Instant)
  case Matching(text: String, amount: Option[BigDecimal])
}

object InflowScope {

  /** The most entries one query returns. */
  val Limit: Int = 200
}

/** A position in the entry list order (newest first): the datetime, then the id. */
final case class EntryKey(datetime: Instant, id: EntryId)

object EntryKey {
  given CursorKey[EntryKey] = new CursorKey[EntryKey] {
    def encode(key: EntryKey): String = s"${key.datetime}|${key.id.toLong}"

    def decode(raw: String): Option[EntryKey] =
      raw.split('|') match {
        case Array(at, id) => for { t <- scala.util.Try(Instant.parse(at)).toOption; i <- EntryId.parse(id).toOption } yield EntryKey(t, i)
        case _             => None
      }
  }
}

/** A position in a register (newest first): the datetime, the entry and the posting's position in it. */
final case class RegisterKey(datetime: Instant, entry: EntryId, idx: Int)

object RegisterKey {
  given CursorKey[RegisterKey] = new CursorKey[RegisterKey] {
    def encode(key: RegisterKey): String = s"${key.datetime}|${key.entry.toLong}|${key.idx}"

    def decode(raw: String): Option[RegisterKey] =
      raw.split('|') match {
        case Array(at, id, idx) =>
          for {
            t <- scala.util.Try(Instant.parse(at)).toOption
            i <- EntryId.parse(id).toOption
            n <- idx.toIntOption.filter(_ >= 0)
          } yield RegisterKey(t, i, n)
        case _ => None
      }
  }
}
