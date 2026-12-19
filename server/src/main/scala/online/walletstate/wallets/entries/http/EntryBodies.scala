package online.walletstate.wallets.entries.http

import online.walletstate.wallets.api.{LedgerFilterQuery, LedgerFilter}
import online.walletstate.common.values.TagInput

import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.api.SubjectId
import zio.schema.annotation.{caseName, discriminatorName}
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant
final case class PostingBody(account: AccountId, asset: AssetId, amount: String, subject: Option[SubjectId], tags: List[TagInput])

object PostingBody {
  given Schema[PostingBody] = DeriveSchema.gen[PostingBody]
}

/** The body of `POST /api/entries`: every field of an entry that a client writes. */
final case class EntryBody(
    datetime: Instant,
    description: Option[String],
    kind: Option[String],
    tags: List[TagInput],
    postings: List[PostingBody]
)

object EntryBody {
  given Schema[EntryBody] = DeriveSchema.gen[EntryBody]
}

/** The body of `PUT /api/entries/{entryId}`: the full body plus the version the client edited. */
final case class UpdateEntryBody(
    version: Int,
    datetime: Instant,
    description: Option[String],
    kind: Option[String],
    tags: List[TagInput],
    postings: List[PostingBody]
) {
  def data: EntryBody = EntryBody(datetime, description, kind, tags, postings)
}

object UpdateEntryBody {
  given Schema[UpdateEntryBody] = DeriveSchema.gen[UpdateEntryBody]
}

final case class FeeBody(category: AccountId, amount: String)

object FeeBody {
  given Schema[FeeBody] = DeriveSchema.gen[FeeBody]
}

final case class LegBody(account: AccountId, asset: AssetId, amount: String)

object LegBody {
  given Schema[LegBody] = DeriveSchema.gen[LegBody]
}

/** The form of a simple entry, discriminated by `kind`. */
@discriminatorName("kind")
sealed trait SimpleFormBody

object SimpleFormBody {
  @caseName("Spending") final case class SpendingForm(
      account: AccountId,
      category: AccountId,
      asset: AssetId,
      amount: String,
      subject: Option[SubjectId]
  ) extends SimpleFormBody
  @caseName("Income") final case class IncomeForm(
      account: AccountId,
      category: AccountId,
      asset: AssetId,
      amount: String,
      subject: Option[SubjectId]
  ) extends SimpleFormBody
  @caseName("Transfer") final case class TransferForm(
      from: AccountId,
      to: AccountId,
      asset: AssetId,
      amount: String,
      fee: Option[FeeBody],
      subject: Option[SubjectId]
  ) extends SimpleFormBody
  @caseName("Exchange") final case class ExchangeForm(from: LegBody, to: LegBody, fee: Option[FeeBody], subject: Option[SubjectId])
      extends SimpleFormBody

  given Schema[SimpleFormBody] = DeriveSchema.gen[SimpleFormBody]
}

final case class SimpleEntryBody(datetime: Instant, description: Option[String], tags: List[TagInput], form: SimpleFormBody)

object SimpleEntryBody {
  given Schema[SimpleEntryBody] = DeriveSchema.gen[SimpleEntryBody]
}

final case class UpdateSimpleEntryBody(
    version: Int,
    datetime: Instant,
    description: Option[String],
    tags: List[TagInput],
    form: SimpleFormBody
) {
  def data: SimpleEntryBody = SimpleEntryBody(datetime, description, tags, form)
}

object UpdateSimpleEntryBody {
  given Schema[UpdateSimpleEntryBody] = DeriveSchema.gen[UpdateSimpleEntryBody]
}

/** The paging parameters of a list. */
final case class PageQuery(limit: Option[Int], cursor: Option[String])

object PageQuery {
  given Schema[PageQuery] = DeriveSchema.gen[PageQuery]
}

/** The query of `GET /api/entries`: the paging and the ledger filter, read as two parameter sets. */
final case class EntriesQuery(page: PageQuery, filter: LedgerFilterQuery)

/** The query of `GET /api/balances`. */
final case class BalancesQuery(at: Option[String], account: Option[String])

object BalancesQuery {
  given Schema[BalancesQuery] = DeriveSchema.gen[BalancesQuery]
}

/** The query of `GET /api/accounts/{accountId}/postings`. */
final case class RegisterQuery(page: PageQuery, filter: LedgerFilterQuery)

/** A valid balances request. */
final case class BalancesFilter(at: Option[java.time.Instant], account: Option[AccountId])

/** A valid register request. */
final case class RegisterFilter(filter: LedgerFilter, page: online.walletstate.common.paging.PageRequest[RegisterKey])

/** A valid entries request. */
final case class EntriesFilter(filter: LedgerFilter, page: online.walletstate.common.paging.PageRequest[EntryKey])
