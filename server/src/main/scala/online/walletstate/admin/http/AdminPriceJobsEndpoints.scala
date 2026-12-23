package online.walletstate.admin.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.{ApiLevel, ApiOperation, WalletStateEndpoints}
import online.walletstate.common.paging.{Cursor, Page, PageRequest}
import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.marketdata.api.*
import online.walletstate.wallets.api.{ApiDates, AssetId}
import zio.http.*
import zio.http.codec.{HttpCodec, PathCodec}
import zio.http.endpoint.Endpoint
import zio.prelude.Validation
import zio.schema.{DeriveSchema, Schema}

import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** The body of a manual run: ISO dates, both today when absent. */
final case class RunBody(from: Option[String], to: Option[String])

object RunBody {
  given Schema[RunBody] = DeriveSchema.gen[RunBody]
}

final case class MappingBody(asset: String, key: Option[String])

object MappingBody {
  given Schema[MappingBody] = DeriveSchema.gen[MappingBody]
}

final case class MappingKeyBody(key: Option[String])

object MappingKeyBody {
  given Schema[MappingKeyBody] = DeriveSchema.gen[MappingKeyBody]
}

/** The query of `GET /api/admin/price-jobs/{job}/runs`. */
final case class RunsQuery(limit: Option[Int], cursor: Option[String])

object RunsQuery {
  given Schema[RunsQuery] = DeriveSchema.gen[RunsQuery]
}

object AdminPriceJobsValidation {

  /** The longest range of one run, in days. */
  val MaxRangeDays: Int = 366

  private val assetOf: Constraint[String, AssetId] = new Constraint[String, AssetId] {
    val rules: List[Rule] = List(Rule.Pattern("id"))

    def validate(raw: String): Validation[Rule, AssetId] =
      AssetId.parse(raw.trim).fold(_ => Validation.fail(Rule.Pattern("id")), Validation.succeed(_))
  }

  private val dateOf = Constraint.optional(ApiDates.constraint)

  /**
   * The dates of a run of `job` seen on `today`: `from` and `to` are dates no later than today, `from` is not after `to`, the range is at most 366
   * days and, for a job with history, not further back than it goes. A job that loads only today is checked by the service.
   */
  def run(job: PriceJobKey, today: LocalDate): Validator[RunBody, RunRange] = {
    def dates(b: RunBody): Option[(LocalDate, LocalDate)] =
      for {
        from <- dateOf.validate(b.from).toOption
        to   <- dateOf.validate(b.to).toOption
      } yield (from.getOrElse(today), to.getOrElse(today))

    def when(b: RunBody)(holds: (LocalDate, LocalDate) => Boolean): Boolean = dates(b).forall(holds(_, _))

    val earliest = job.historyDays.filter(_ > 0).map(today.minusDays(_))

    Validator(
      Validator.field("from", (b: RunBody) => b.from, dateOf),
      Validator.field("to", (b: RunBody) => b.to, dateOf)
    )((from, to) => RunRange(from.getOrElse(today), to.getOrElse(today)))
      .ensure[RunBody]("to", Rule.Pattern("notFuture"))(b => when(b)((_, to) => !to.isAfter(today)))
      .ensure[RunBody]("to", Rule.NotBefore("from"))(b => when(b)((from, to) => !to.isBefore(from)))
      .ensure[RunBody]("from", Rule.Pattern("rangeTooLong"))(b =>
        when(b)((from, to) => to.isBefore(from) || ChronoUnit.DAYS.between(from, to) < MaxRangeDays)
      )
      .ensure[RunBody]("from", Rule.Pattern("withinHistory"))(b => when(b)((from, _) => earliest.forall(!from.isBefore(_))))
  }

  /** The run validator as an endpoint documents it: every rule a field can break. */
  val runFields: Validator[RunBody, RunRange] = run(PriceJobKey.CoinGecko, LocalDate.EPOCH)

  /** A job with keys needs one; a job without keys takes none, and one that is sent is dropped. */
  def mapping(job: PriceJobKey): Validator[MappingBody, MappingData] =
    Validator(
      Validator.field("asset", (b: MappingBody) => b.asset, assetOf),
      key[MappingBody](job, _.key)
    )(MappingData.apply)

  val mappingFields: Validator[MappingBody, MappingData] = mapping(PriceJobKey.CoinGecko)

  def keyOnly(job: PriceJobKey): Validator[MappingKeyBody, Option[SourceKey]] = key[MappingKeyBody](job, _.key)

  val keyFields: Validator[MappingKeyBody, Option[SourceKey]] = keyOnly(PriceJobKey.CoinGecko)

  private def key[In](job: PriceJobKey, get: In => Option[String]): Validator[In, Option[SourceKey]] =
    if (job.hasKey) Validator.field("key", (in: In) => get(in).getOrElse(""), SourceKey.constraint).contramapSome
    else Validator[In, Option[SourceKey]](Nil, _ => Validation.succeed(None))

  private val limit  = Constraint.optional(Constraint.range(1, RunKey.MaxLimit))
  private val cursor = Constraint.optional(Cursor.constraint[RunKey])

  val runs: Validator[RunsQuery, PageRequest[RunKey]] =
    Validator(
      Validator.field("limit", (q: RunsQuery) => q.limit, limit),
      Validator.field("cursor", (q: RunsQuery) => q.cursor, cursor)
    )((l, c) => PageRequest(l.getOrElse(RunKey.DefaultLimit), c))

  extension [In](v: Validator[In, SourceKey]) private def contramapSome: Validator[In, Option[SourceKey]] = Validator(v)(Some(_))
}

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
