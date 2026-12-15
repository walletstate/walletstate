package online.walletstate.wallets.unsorted.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.paging.Page
import online.walletstate.wallets.api.EntryId
import online.walletstate.wallets.entries.domain.{EntryNotFound, EntryVersionConflict, EntryView}
import online.walletstate.wallets.unsorted.domain.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait UnsortedEndpoints extends WalletStateEndpoints {
  private val Tag = "Unsorted"

  val listUnsorted =
    Endpoint(RoutePattern.GET / "api" / "unsorted")
      .walletStateEndpoint(Tag)
      .summary("List the Unsorted queue")
      .description(
        "Returns entries that are still balanced against the system Unsorted account, i.e. not yet assigned to a real category or account, one page at a time. Fix one with updateEntry or updateSimpleEntry."
      )
      .query(HttpCodec.query[UnsortedPageQuery])
      .out[Page[EntryView]]
      .validates(UnsortedValidation.queue)

  val getUnsortedSummary =
    Endpoint(RoutePattern.GET / "api" / "unsorted" / "summary")
      .walletStateEndpoint(Tag)
      .summary("Summarize the Unsorted queue")
      .description(
        "Returns how many entries wait in the Unsorted queue and their balances per asset."
      )
      .out[UnsortedSummary]

  val listUnsortedPairs =
    Endpoint(RoutePattern.GET / "api" / "unsorted" / "pairs")
      .walletStateEndpoint(Tag)
      .summary("List proposed transfer pairs")
      .description(
        "Returns pairs of Unsorted entries that look like the two halves of one transfer between the wallet's own accounts, each as an outgoing and an incoming entry with its version, ready for createUnsortedMerge."
      )
      .out[List[PairView]]

  val createUnsortedMerge =
    Endpoint(RoutePattern.POST / "api" / "unsorted" / "merges")
      .walletStateEndpoint(Tag)
      .summary("Merge two entries into one transfer")
      .description(
        "Merges the two halves of an own-account transfer into one Transfer entry. Send the outgoing and the incoming entry with the versions listed by listUnsortedPairs."
      )
      .in[MergeBody]
      .out[EntryView](Status.Created)
      .errors[EntryNotFound | EntryVersionConflict | UnsortedPairInvalid]
      .validates(UnsortedValidation.merge)

  val listUnsortedMerges =
    Endpoint(RoutePattern.GET / "api" / "unsorted" / "merges")
      .walletStateEndpoint(Tag)
      .summary("List merges")
      .description(
        "Returns merged transfers, newest first, one page at a time; each can be undone."
      )
      .query(HttpCodec.query[MergesQuery])
      .out[Page[MergeView]]
      .validates(UnsortedValidation.merges)

  val undoUnsortedMerge =
    Endpoint(RoutePattern.POST / "api" / "unsorted" / "merges" / EntryId.path("entryId") / "undo")
      .walletStateEndpoint(Tag)
      .summary("Undo a merge")
      .description(
        "Splits a merged transfer back into its two Unsorted entries. Send the merged entry's current version."
      )
      .in[UndoBody]
      .out[PairView]
      .errors[UnsortedMergeNotFound | EntryVersionConflict]
      .validates(UnsortedValidation.undo)

  val dismissUnsortedPair =
    Endpoint(RoutePattern.POST / "api" / "unsorted" / "dismissals")
      .walletStateEndpoint(Tag)
      .summary("Dismiss a proposed pair")
      .description(
        "Tells the server that two Unsorted entries are not a transfer pair, so it is not proposed again."
      )
      .in[DismissBody]
      .out[Unit](Status.NoContent)
      .errors[EntryNotFound | UnsortedPairInvalid]

  val endpoints: List[ApiOperation] = List(
    listUnsorted.operation("listUnsorted", ApiLevel.Wallet),
    getUnsortedSummary.operation("getUnsortedSummary", ApiLevel.Wallet),
    listUnsortedPairs.operation("listUnsortedPairs", ApiLevel.Wallet),
    createUnsortedMerge.operation("createUnsortedMerge", ApiLevel.Wallet),
    listUnsortedMerges.operation("listUnsortedMerges", ApiLevel.Wallet),
    undoUnsortedMerge.operation("undoUnsortedMerge", ApiLevel.Wallet),
    dismissUnsortedPair.operation("dismissUnsortedPair", ApiLevel.Wallet)
  )
}

object UnsortedEndpoints extends UnsortedEndpoints
