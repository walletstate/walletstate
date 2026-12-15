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
      .out[PriceJobList]

  val listPriceRuns =
    Endpoint(RoutePattern.GET / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "runs")
      .walletStateEndpoint(Tag)
      .query(HttpCodec.query[RunsQuery])
      .out[Page[PriceRunSummary]]
      .errors[PriceJobNotFound]
      .validates(AdminPriceJobsValidation.runs)

  val getPriceRun =
    Endpoint(RoutePattern.GET / "api" / "admin" / "price-runs" / PriceRunId.path("runId"))
      .walletStateEndpoint(Tag)
      .out[PriceRunView]
      .errors[PriceRunNotFound]

  val startPriceRun =
    Endpoint(RoutePattern.POST / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "runs")
      .walletStateEndpoint(Tag)
      .in[RunBody]
      .out[PriceRunView](Status.Accepted)
      .errors[PriceJobNotFound | PriceJobRangeUnsupported | PriceJobRunning]
      .validates(AdminPriceJobsValidation.runFields)

  val listPriceJobAssets =
    Endpoint(RoutePattern.GET / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets")
      .walletStateEndpoint(Tag)
      .out[List[MappingView]]
      .errors[PriceJobNotFound | PriceJobHasNoMapping]

  val addPriceJobAsset =
    Endpoint(RoutePattern.POST / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets")
      .walletStateEndpoint(Tag)
      .in[MappingBody]
      .out[MappingView](Status.Created)
      .errors[PriceJobNotFound | PriceJobHasNoMapping | PriceJobAssetInvalid | PriceJobAssetTaken]
      .validates(AdminPriceJobsValidation.mappingFields)

  val changePriceJobAsset =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
      .in[MappingKeyBody]
      .out[MappingView]
      .errors[PriceJobNotFound | PriceJobHasNoMapping | PriceJobAssetNotFound | PriceJobAssetTaken]
      .validates(AdminPriceJobsValidation.keyFields)

  val removePriceJobAsset =
    Endpoint(RoutePattern.DELETE / "api" / "admin" / "price-jobs" / PathCodec.string("job") / "assets" / AssetId.path("assetId"))
      .walletStateEndpoint(Tag)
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
