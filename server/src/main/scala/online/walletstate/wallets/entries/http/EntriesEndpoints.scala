package online.walletstate.wallets.entries.http

import online.walletstate.wallets.api.LedgerFilterQuery
import online.walletstate.wallets.api.{AccountId, EntryId}
import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.paging.Page
import online.walletstate.wallets.accounts.domain.AccountNotFound
import online.walletstate.wallets.entries.domain.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint
trait EntriesEndpoints extends WalletStateEndpoints {
  private val Tag = "Entries"

  val listEntries =
    Endpoint(RoutePattern.GET / "api" / "entries")
      .walletStateEndpoint(Tag)
      .summary("List ledger entries")
      .description(
        "Returns entries newest first, one page at a time (limit and cursor), optionally filtered by text, period, accounts, categories, assets, subjects, folders, tags and amount. Each entry shows its postings: signed amounts per account and asset that balance to zero per asset."
      )
      .query(HttpCodec.query[PageQuery])
      .query(HttpCodec.query[LedgerFilterQuery])
      .out[Page[EntryView]]
      .validates(EntriesValidation.list)

  val getEntry =
    Endpoint(RoutePattern.GET / "api" / "entries" / EntryId.path("entryId"))
      .walletStateEndpoint(Tag)
      .summary("Get an entry")
      .description(
        "Returns one entry with its current version number and its postings. Updates and deletions need that version."
      )
      .out[EntryView]
      .errors[EntryNotFound]

  val createEntry =
    Endpoint(RoutePattern.POST / "api" / "entries")
      .walletStateEndpoint(Tag)
      .summary("Create an entry with explicit postings")
      .description(
        "Records an entry with any number of postings: positive amounts increase an account, negative decrease it, and the amounts must sum to zero for each asset. Prefer createSimpleEntry for a plain spending, income, transfer or exchange."
      )
      .in[EntryBody]
      .out[EntryView](Status.Created)
      .errors[EntryUnbalanced | EntryAccountNotFound | EntryAssetNotEnabled | EntryAssetNotSupported | EntryAccountRetired | EntrySubjectNotFound |
        EntrySubjectRetired]
      .validates(EntriesValidation.create)

  val updateEntry =
    Endpoint(RoutePattern.PUT / "api" / "entries" / EntryId.path("entryId"))
      .walletStateEndpoint(Tag)
      .summary("Replace an entry")
      .description(
        "Replaces the whole entry with the given postings. Send the entry's current version; if it changed meanwhile the update is refused as a version conflict, so read the entry again."
      )
      .in[UpdateEntryBody]
      .out[EntryView]
      .errors[
        EntryNotFound | EntryVersionConflict | EntryUnbalanced | EntryAccountNotFound | EntryAssetNotEnabled | EntryAssetNotSupported |
          EntryAccountRetired | EntrySubjectNotFound | EntrySubjectRetired
      ]
      .validates(EntriesValidation.update)

  val deleteEntry =
    Endpoint(RoutePattern.DELETE / "api" / "entries" / EntryId.path("entryId"))
      .walletStateEndpoint(Tag)
      .summary("Delete an entry")
      .description(
        "Deletes an entry, keeping it in the version history. The version query parameter must be the entry's current version."
      )
      .query(HttpCodec.query[Int]("version"))
      .out[Unit](Status.NoContent)
      .errors[EntryNotFound | EntryVersionConflict]

  val createSimpleEntry =
    Endpoint(RoutePattern.POST / "api" / "entries" / "simple")
      .walletStateEndpoint(Tag)
      .summary("Record a spending, income, transfer or exchange")
      .description(
        "Records an entry from a simple form chosen by form.kind: Spending (account to an Expense category), Income (Income category to account), Transfer (between two own accounts, optional fee) or Exchange (two assets). Amounts in a form are positive decimal strings; the server derives the balanced postings."
      )
      .in[SimpleEntryBody]
      .out[EntryView](Status.Created)
      .errors[
        EntryUnbalanced | EntryAccountNotFound | EntryAssetNotEnabled | EntryAssetNotSupported | EntryAccountRetired | EntrySubjectNotFound |
          EntrySubjectRetired | EntryFormAccountMismatch
      ]
      .validates(EntriesValidation.createSimple)

  val updateSimpleEntry =
    Endpoint(RoutePattern.PUT / "api" / "entries" / EntryId.path("entryId") / "simple")
      .walletStateEndpoint(Tag)
      .summary("Replace an entry through a simple form")
      .description(
        "Replaces an entry with the postings of a simple form (Spending, Income, Transfer or Exchange). Send the entry's current version."
      )
      .in[UpdateSimpleEntryBody]
      .out[EntryView]
      .errors[
        EntryNotFound | EntryVersionConflict | EntryUnbalanced | EntryAccountNotFound | EntryAssetNotEnabled | EntryAssetNotSupported |
          EntryAccountRetired | EntrySubjectNotFound | EntrySubjectRetired | EntryFormAccountMismatch
      ]
      .validates(EntriesValidation.updateSimple)

  val listEntryVersions =
    Endpoint(RoutePattern.GET / "api" / "entries" / EntryId.path("entryId") / "versions")
      .walletStateEndpoint(Tag)
      .summary("List the versions of an entry")
      .description(
        "Returns the history of an entry, newest first: every earlier state with its postings, who changed it and when."
      )
      .out[List[EntryVersionView]]
      .errors[EntryNotFound]

  val listBalances =
    Endpoint(RoutePattern.GET / "api" / "balances")
      .walletStateEndpoint(Tag)
      .summary("List account balances")
      .description(
        "Returns the balance of each account and asset, as of now or of a given instant, optionally for one account. Balances are decimal strings in the asset's units."
      )
      .query(HttpCodec.query[BalancesQuery])
      .out[List[AccountBalance]]
      .errors[AccountNotFound]
      .validates(EntriesValidation.balances)

  val listAccountPostings =
    Endpoint(RoutePattern.GET / "api" / "accounts" / AccountId.path("accountId") / "postings")
      .walletStateEndpoint(Tag)
      .summary("List the postings of an account")
      .description(
        "Returns the account's register: its postings newest first with a running balance, one page at a time, optionally filtered like listEntries. Account ids come from listAccounts."
      )
      .query(HttpCodec.query[PageQuery])
      .query(HttpCodec.query[LedgerFilterQuery])
      .out[Page[RegisterRowView]]
      .errors[AccountNotFound]
      .validates(EntriesValidation.register)

  val endpoints: List[ApiOperation] = List(
    listEntries.operation("listEntries", ApiLevel.Wallet),
    getEntry.operation("getEntry", ApiLevel.Wallet),
    createEntry.operation("createEntry", ApiLevel.Wallet),
    updateEntry.operation("updateEntry", ApiLevel.Wallet),
    deleteEntry.operation("deleteEntry", ApiLevel.Wallet),
    createSimpleEntry.operation("createSimpleEntry", ApiLevel.Wallet),
    updateSimpleEntry.operation("updateSimpleEntry", ApiLevel.Wallet),
    listEntryVersions.operation("listEntryVersions", ApiLevel.Wallet),
    listBalances.operation("listBalances", ApiLevel.Wallet),
    listAccountPostings.operation("listAccountPostings", ApiLevel.Wallet)
  )
}

object EntriesEndpoints extends EntriesEndpoints
