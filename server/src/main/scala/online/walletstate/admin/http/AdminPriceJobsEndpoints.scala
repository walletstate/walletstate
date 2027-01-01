package online.walletstate.admin.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.{ApiLevel, ApiOperation, WalletStateEndpoints}
import online.walletstate.common.paging.Page
import online.walletstate.marketdata.api.*
import online.walletstate.wallets.api.AssetId
import zio.http.*
import zio.http.codec.{HttpCodec, PathCodec}
import zio.http.endpoint.Endpoint
import zio.schema.Schema

trait AdminPriceJobsEndpoints extends WalletStateEndpoints {
  private val Tag = "Admin"

  val listPriceJobs =
    Endpoint(RoutePattern.GET / "api" / "admin" / "price-jobs")
      .walletStateEndpoint(Tag)
      .summary("List the price jobs")
      .description(
        "Returns today's date in the market-data time zone and the fixed jobs that load market prices: NbuRates (official rates of the global currencies in UAH), CoinGecko (crypto in USD), Inzhur (fund net asset values in UAH) and BondAccrual (bonds from their terms, in the face asset). Each comes with whether it keeps a list of assets and needs a source key, how many days of history it has (none means unlimited, 0 only today), its next scheduled run and its last run."
      )
      .out[PriceJobList]

  val listPriceRuns =
    Endpoint(RoutePattern.GET / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "runs")
      .walletStateEndpoint(Tag)
      .summary("List the runs of a price job")
      .description(
        "Lists the runs of one job, newest first, one page at a time, with status, dates, the number of prices written and the number of problems. job is a key from listPriceJobs, for example CoinGecko."
      )
      .query(HttpCodec.query[RunsQuery])
      .out[Page[PriceRunSummary]]
      .errors[PriceJobNotFound]
      .validates(AdminPriceJobsValidation.runs)

  val getPriceRun =
    Endpoint(RoutePattern.GET / "api" / "admin" / "price-runs" / PriceRunId.path("runId"))
      .walletStateEndpoint(Tag)
      .summary("Get a price run")
      .description(
        "Returns one run with its status (Running, Succeeded, PartlyFailed or Failed), the number of prices written and its first 100 problems out of problemCount. The run id comes from listPriceRuns or startPriceRun."
      )
      .out[PriceRunView]
      .errors[PriceRunNotFound]

  val startPriceRun =
    Endpoint(RoutePattern.POST / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "runs")
      .walletStateEndpoint(Tag)
      .summary("Start a price job run")
      .description(
        "Starts a run in the background that loads market prices from from to to (yyyy-MM-dd, both included, each today when omitted) for every wallet, overwriting prices of the same pair and instant, and returns it as Running; follow it with getPriceRun. A range is at most 366 days, not in the future and not older than the job's historyDays (Inzhur loads only today), and one job runs once at a time."
      )
      .in[RunBody]
      .out[PriceRunView](Status.Accepted)
      .errors[PriceJobNotFound | PriceJobRangeUnsupported | PriceJobRunning]
      .validates(AdminPriceJobsValidation.runFields)

  val listPriceJobAssets =
    Endpoint(RoutePattern.GET / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets")
      .walletStateEndpoint(Tag)
      .summary("List the assets a price job loads")
      .description(
        "Returns the assets in the list of one job (CoinGecko, Inzhur or BondAccrual), each with its source key where the job has keys. NbuRates keeps no list: it takes every active global currency with an iso4217 identifier that the NBU publishes."
      )
      .out[List[MappingView]]
      .errors[PriceJobNotFound | PriceJobHasNoMapping]

  val addPriceJobAsset =
    Endpoint(RoutePattern.POST / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets")
      .walletStateEndpoint(Tag)
      .summary("Add an asset to a price job")
      .description(
        "Adds an active global asset to the list a job loads from its next run: a Crypto asset for CoinGecko with key the CoinGecko coin id (for example bitcoin), a Fund for Inzhur with key the fund's Inzhur slug, or a Bond for BondAccrual without a key. An asset is listed once per job and a key belongs to one asset."
      )
      .in[MappingBody]
      .out[MappingView](Status.Created)
      .errors[PriceJobNotFound | PriceJobHasNoMapping | PriceJobAssetInvalid | PriceJobAssetTaken]
      .validates(AdminPriceJobsValidation.mappingFields)

  val changePriceJobAsset =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .summary("Change the source key of a price job asset")
      .description(
        "Replaces the key of an asset already in a job's list (the CoinGecko coin id or the Inzhur slug); for BondAccrual, which has no keys, nothing changes. Ids come from listPriceJobAssets."
      )
      .in[MappingKeyBody]
      .out[MappingView]
      .errors[PriceJobNotFound | PriceJobHasNoMapping | PriceJobAssetNotFound | PriceJobAssetTaken]
      .validates(AdminPriceJobsValidation.keyFields)

  val removePriceJobAsset =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .summary("Remove an asset from a price job")
      .description(
        "Takes an asset out of the list of one job, so later runs no longer load its price for any wallet; prices already stored stay. Ids come from listPriceJobAssets."
      )
      .out[Unit](Status.NoContent)
      .errors[PriceJobNotFound | PriceJobHasNoMapping | PriceJobAssetNotFound]

  val endpoints: List[ApiOperation] = List(
    listPriceJobs.operation("listPriceJobs", ApiLevel.Admin),
    listPriceRuns.operation("listPriceRuns", ApiLevel.Admin),
    getPriceRun.operation("getPriceRun", ApiLevel.Admin),
    startPriceRun.operation("startPriceRun", ApiLevel.Admin),
    listPriceJobAssets.operation("listPriceJobAssets", ApiLevel.Admin),
    addPriceJobAsset.operation("addPriceJobAsset", ApiLevel.Admin),
    changePriceJobAsset.operation("changePriceJobAsset", ApiLevel.Admin),
    removePriceJobAsset.operation("removePriceJobAsset", ApiLevel.Admin)
  )
}

object AdminPriceJobsEndpoints extends AdminPriceJobsEndpoints
