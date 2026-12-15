package online.walletstate.imports.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.imports.domain.*
import online.walletstate.common.paging.Page
import zio.http.*
import zio.http.codec.{HttpCodec, HttpContentCodec, PathCodec}
import zio.http.endpoint.Endpoint

trait ImportsEndpoints extends WalletStateEndpoints {
  private val Tag     = "Imports"
  private val HookTag = "ImportHooks"

  val listLookups =
    Endpoint(RoutePattern.GET / "api" / "imports" / "lookups")
      .walletStateEndpoint(Tag)
      .summary("List import lookups")
      .description(
        "Returns the wallet's lookups: tables that resolve values from a bank or exchange (card, IBAN, MCC, currency, keywords) to accounts or assets."
      )
      .out[List[LookupView]]

  val createLookup =
    Endpoint(RoutePattern.POST / "api" / "imports" / "lookups")
      .walletStateEndpoint(Tag)
      .summary("Create an import lookup")
      .description(
        "Creates a lookup with its rules that map incoming values to accounts or assets."
      )
      .in[LookupBody]
      .out[LookupView](Status.Created)
      .errors[LookupNameTaken | LookupLimitReached | LookupAccountNotFound | LookupAssetNotEnabled]
      .validates(ImportsValidation.createLookup)

  val getLookup =
    Endpoint(RoutePattern.GET / "api" / "imports" / "lookups" / LookupId.path("lookupId"))
      .walletStateEndpoint(Tag)
      .summary("Get an import lookup")
      .description(
        "Returns one lookup with its rules."
      )
      .out[LookupView]
      .errors[LookupNotFound]

  val updateLookup =
    Endpoint(RoutePattern.PUT / "api" / "imports" / "lookups" / LookupId.path("lookupId"))
      .walletStateEndpoint(Tag)
      .summary("Update an import lookup")
      .description(
        "Replaces the name and rules of a lookup."
      )
      .in[LookupUpdateBody]
      .out[LookupView]
      .errors[LookupNotFound | LookupNameTaken | LookupAccountNotFound | LookupAssetNotEnabled]
      .validates(ImportsValidation.updateLookup)

  val deleteLookup =
    Endpoint(RoutePattern.DELETE / "api" / "imports" / "lookups" / LookupId.path("lookupId"))
      .walletStateEndpoint(Tag)
      .summary("Delete an import lookup")
      .description(
        "Deletes a lookup that no mapper uses."
      )
      .out[Unit](Status.NoContent)
      .errors[LookupNotFound | LookupInUse]

  val listMappers =
    Endpoint(RoutePattern.GET / "api" / "imports" / "mappers")
      .walletStateEndpoint(Tag)
      .summary("List import mappers")
      .description(
        "Returns the mappers: definitions that read fields from a JSON or CSV payload and turn each row into a balanced entry draft."
      )
      .out[List[MapperView]]

  val createMapper =
    Endpoint(RoutePattern.POST / "api" / "imports" / "mappers")
      .walletStateEndpoint(Tag)
      .summary("Create an import mapper")
      .description(
        "Creates a mapper: how to read a payload and which accounts, assets and lookups to use for the entry drafts."
      )
      .in[MapperBody]
      .out[MapperView](Status.Created)
      .errors[
        MapperNameTaken | MapperLimitReached | MapperLookupNotFound | MapperLookupWrongTarget | MapperAccountNotFound | MapperAccountWrongType |
          MapperAssetNotEnabled
      ]
      .validates(ImportsValidation.mapper)

  val getMapper =
    Endpoint(RoutePattern.GET / "api" / "imports" / "mappers" / MapperId.path("mapperId"))
      .walletStateEndpoint(Tag)
      .summary("Get an import mapper")
      .description(
        "Returns one mapper with its full definition."
      )
      .out[MapperView]
      .errors[MapperNotFound]

  val updateMapper =
    Endpoint(RoutePattern.PUT / "api" / "imports" / "mappers" / MapperId.path("mapperId"))
      .walletStateEndpoint(Tag)
      .summary("Update an import mapper")
      .description(
        "Replaces the definition of a mapper."
      )
      .in[MapperBody]
      .out[MapperView]
      .errors[
        MapperNotFound | MapperFieldInUse | MapperNameTaken | MapperLookupNotFound | MapperLookupWrongTarget | MapperAccountNotFound |
          MapperAccountWrongType | MapperAssetNotEnabled
      ]
      .validates(ImportsValidation.mapper)

  val deleteMapper =
    Endpoint(RoutePattern.DELETE / "api" / "imports" / "mappers" / MapperId.path("mapperId"))
      .walletStateEndpoint(Tag)
      .summary("Delete an import mapper")
      .description(
        "Deletes a mapper that no source uses."
      )
      .out[Unit](Status.NoContent)
      .errors[MapperNotFound | MapperInUse]

  val previewMapper =
    Endpoint(RoutePattern.POST / "api" / "imports" / "mappers" / "preview")
      .walletStateEndpoint(Tag)
      .summary("Preview a mapper on a sample")
      .description(
        "Runs a mapper on a pasted sample payload and returns the entry drafts and any problems, without writing anything."
      )
      .in[PreviewBody]
      .out[MapperPreview]
      .errors[
        MapperLookupNotFound | MapperLookupWrongTarget | MapperAccountNotFound | MapperAccountWrongType | MapperAssetNotEnabled |
          MapperSampleUnreadable
      ]
      .validates(ImportsValidation.preview)

  val listSources =
    Endpoint(RoutePattern.GET / "api" / "imports" / "sources")
      .walletStateEndpoint(Tag)
      .summary("List import sources")
      .description(
        "Returns the sources: a mapper bound to a commit mode (automatic or after review) and a secret webhook URL."
      )
      .out[List[SourceView]]

  val createSource =
    Endpoint(RoutePattern.POST / "api" / "imports" / "sources")
      .walletStateEndpoint(Tag)
      .summary("Create an import source")
      .description(
        "Creates a source that a bank or exchange can post transactions to. The response includes its webhook secret."
      )
      .in[NewSourceBody]
      .out[SourceView](Status.Created)
      .errors[SourceNameTaken | SourceLimitReached | SourceMapperNotFound | SourceDedupFieldInvalid]
      .validates(IngestValidation.newSource)

  val getSource =
    Endpoint(RoutePattern.GET / "api" / "imports" / "sources" / SourceId.path("sourceId"))
      .walletStateEndpoint(Tag)
      .summary("Get an import source")
      .description(
        "Returns one source with its counters and webhook URL."
      )
      .out[SourceView]
      .errors[SourceNotFound]

  val updateSource =
    Endpoint(RoutePattern.PUT / "api" / "imports" / "sources" / SourceId.path("sourceId"))
      .walletStateEndpoint(Tag)
      .summary("Update an import source")
      .description(
        "Replaces the name, mapper, commit mode and dedup settings of a source."
      )
      .in[SourceBody]
      .out[SourceView]
      .errors[SourceNotFound | SourceNameTaken | SourceMapperNotFound | SourceDedupFieldInvalid]
      .validates(IngestValidation.source)

  val deleteSource =
    Endpoint(RoutePattern.DELETE / "api" / "imports" / "sources" / SourceId.path("sourceId"))
      .walletStateEndpoint(Tag)
      .summary("Delete an import source")
      .description(
        "Deletes a source with its deliveries and items; committed entries stay."
      )
      .out[Unit](Status.NoContent)
      .errors[SourceNotFound | SourceHasEntries]

  val rotateSourceSecret =
    Endpoint(RoutePattern.POST / "api" / "imports" / "sources" / SourceId.path("sourceId") / "rotate-secret")
      .walletStateEndpoint(Tag)
      .summary("Rotate the webhook secret of a source")
      .description(
        "Replaces the secret in the source's webhook URL; the old URL stops working at once."
      )
      .out[SourceView]
      .errors[SourceNotFound]

  val listSourceItems =
    Endpoint(RoutePattern.GET / "api" / "imports" / "sources" / SourceId.path("sourceId") / "items")
      .walletStateEndpoint(Tag)
      .summary("List the items of a source")
      .description(
        "Returns the items received by a source with their drafts and statuses (pending, committed, discarded, failed), one page at a time."
      )
      .query(HttpCodec.query[ItemsQuery])
      .out[Page[ItemView]]
      .errors[SourceNotFound]
      .validates(IngestValidation.items)

  val listSourceDeliveries =
    Endpoint(RoutePattern.GET / "api" / "imports" / "sources" / SourceId.path("sourceId") / "deliveries")
      .walletStateEndpoint(Tag)
      .summary("List the deliveries of a source")
      .description(
        "Returns the raw deliveries a source has received, newest first, one page at a time."
      )
      .query(HttpCodec.query[ImportsPageQuery])
      .out[Page[DeliveryView]]
      .errors[SourceNotFound]
      .validates(IngestValidation.deliveries)

  val commitItems =
    Endpoint(RoutePattern.POST / "api" / "imports" / "sources" / SourceId.path("sourceId") / "commit")
      .walletStateEndpoint(Tag)
      .summary("Commit import items")
      .description(
        "Turns pending items into ledger entries. Send the item ids, or commit every pending item of the source."
      )
      .in[ItemsBody]
      .out[List[ItemView]]
      .errors[SourceNotFound | ItemsNotFound | ItemsNotPending]
      .validates(IngestValidation.named)

  val discardItems =
    Endpoint(RoutePattern.POST / "api" / "imports" / "sources" / SourceId.path("sourceId") / "discard")
      .walletStateEndpoint(Tag)
      .summary("Discard import items")
      .description(
        "Marks pending items as discarded so they are not committed."
      )
      .in[ItemsBody]
      .out[List[ItemView]]
      .errors[SourceNotFound | ItemsNotFound | ItemsNotPending]
      .validates(IngestValidation.named)

  val remapSource =
    Endpoint(RoutePattern.POST / "api" / "imports" / "sources" / SourceId.path("sourceId") / "remap")
      .walletStateEndpoint(Tag)
      .summary("Re-map the stored items of a source")
      .description(
        "Runs the source's current mapper again over its stored deliveries that are not committed yet."
      )
      .out[RemapView]
      .errors[SourceNotFound]

  val getDeliveryPayload =
    Endpoint(RoutePattern.GET / "api" / "imports" / "deliveries" / DeliveryId.path("deliveryId") / "payload")
      .walletStateEndpoint(Tag)
      .summary("Get the payload of a delivery")
      .description(
        "Returns the payload exactly as it was received."
      )
      .out[PayloadView]
      .errors[DeliveryNotFound]

  // A bank posts whatever media type it likes: the body is the text as received.
  val receiveHook = {
    given HttpContentCodec[String] = RawText.codec
    Endpoint(RoutePattern.POST / "api" / "imports" / "hooks" / PathCodec.string("secret"))
      .tag(HookTag)
      .in[String]
      .out[Unit]
  }

  val checkHook =
    Endpoint(RoutePattern.GET / "api" / "imports" / "hooks" / PathCodec.string("secret"))
      .tag(HookTag)
      .out[Unit]

  val endpoints: List[ApiOperation] = List(
    listLookups.operation("listLookups", ApiLevel.Wallet),
    createLookup.operation("createLookup", ApiLevel.Wallet),
    getLookup.operation("getLookup", ApiLevel.Wallet),
    updateLookup.operation("updateLookup", ApiLevel.Wallet),
    deleteLookup.operation("deleteLookup", ApiLevel.Wallet),
    listMappers.operation("listMappers", ApiLevel.Wallet),
    createMapper.operation("createMapper", ApiLevel.Wallet),
    getMapper.operation("getMapper", ApiLevel.Wallet),
    updateMapper.operation("updateMapper", ApiLevel.Wallet),
    deleteMapper.operation("deleteMapper", ApiLevel.Wallet),
    previewMapper.operation("previewMapper", ApiLevel.Wallet, readOnly = true),
    listSources.operation("listSources", ApiLevel.Wallet),
    createSource.operation("createSource", ApiLevel.Wallet),
    getSource.operation("getSource", ApiLevel.Wallet),
    updateSource.operation("updateSource", ApiLevel.Wallet),
    deleteSource.operation("deleteSource", ApiLevel.Wallet),
    rotateSourceSecret.operation("rotateSourceSecret", ApiLevel.Wallet),
    listSourceItems.operation("listSourceItems", ApiLevel.Wallet),
    listSourceDeliveries.operation("listSourceDeliveries", ApiLevel.Wallet),
    commitItems.operation("commitItems", ApiLevel.Wallet),
    discardItems.operation("discardItems", ApiLevel.Wallet),
    remapSource.operation("remapSource", ApiLevel.Wallet),
    getDeliveryPayload.operation("getDeliveryPayload", ApiLevel.Wallet),
    receiveHook.operation("receiveHook", ApiLevel.Public),
    checkHook.operation("checkHook", ApiLevel.Public)
  )
}

object ImportsEndpoints extends ImportsEndpoints {

  /** The path the secret follows; the access log hides it. */
  val HookPath: String = "/api/imports/hooks"
}
