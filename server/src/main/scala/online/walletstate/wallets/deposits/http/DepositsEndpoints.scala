package online.walletstate.wallets.deposits.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.deposits.domain.*
import online.walletstate.wallets.entries.domain.{EntryAccountRetired, EntryAssetNotEnabled, EntryAssetNotSupported, EntrySubjectRetired}
import online.walletstate.wallets.api.SubjectId
import online.walletstate.wallets.subjects.domain.{SubjectNotFound}
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait DepositsEndpoints extends WalletStateEndpoints {
  private val Tag = "Deposits"

  val getDepositTerms =
    Endpoint(RoutePattern.GET / "api" / "subjects" / SubjectId.path("subjectId") / "deposit")
      .walletStateEndpoint(Tag)
      .summary("Get the deposit terms of a subject")
      .description(
        "Returns the deposit terms of a subject: term, renewal, dated rates, day basis and interest destination. Fails if the subject has no terms."
      )
      .out[DepositTerms]
      .errors[SubjectNotFound | DepositTermsNotFound]

  val setDepositTerms =
    Endpoint(RoutePattern.PUT / "api" / "subjects" / SubjectId.path("subjectId") / "deposit")
      .walletStateEndpoint(Tag)
      .summary("Set the deposit terms of a subject")
      .description(
        "Creates or replaces the deposit terms of a subject. Recorded accrual periods cannot be moved."
      )
      .in[DepositTermsBody]
      .out[DepositTerms]
      .errors[SubjectNotFound | DepositAccountInvalid | DepositReferenceInvalid | DepositRecordedPeriodsMoved]
      .validates(DepositsValidation.terms)

  val removeDepositTerms =
    Endpoint(RoutePattern.DELETE / "api" / "subjects" / SubjectId.path("subjectId") / "deposit")
      .walletStateEndpoint(Tag)
      .summary("Remove the deposit terms of a subject")
      .description(
        "Removes the deposit terms of a subject; recorded accrual entries stay."
      )
      .out[Unit](Status.NoContent)
      .errors[SubjectNotFound | DepositTermsNotFound]

  val getDepositSchedule =
    Endpoint(RoutePattern.GET / "api" / "subjects" / SubjectId.path("subjectId") / "deposit" / "schedule")
      .walletStateEndpoint(Tag)
      .summary("Get the accrual schedule of a deposit")
      .description(
        "Returns the accrual periods of a deposit computed from the account's daily balance and the dated rates, each with its status and amounts."
      )
      .query(HttpCodec.query[ScheduleQuery])
      .out[List[SchedulePeriod]]
      .errors[SubjectNotFound | DepositTermsNotFound]
      .validates(DepositsValidation.schedule)

  val recordDepositAccrual =
    Endpoint(RoutePattern.POST / "api" / "subjects" / SubjectId.path("subjectId") / "deposit" / "accruals")
      .walletStateEndpoint(Tag)
      .summary("Record a deposit accrual")
      .description(
        "Records a due accrual period as an income entry, once. Send the period and the amounts to post."
      )
      .in[AccrualBody]
      .out[SchedulePeriod](Status.Created)
      .errors[
        SubjectNotFound | DepositTermsNotFound | DepositPeriodNotFound | DepositAccrualNotDue | DepositAccrualRecorded | DepositRateMissing |
          DepositAccrualAmountsInvalid | EntryAccountRetired | EntryAssetNotEnabled | EntryAssetNotSupported | EntrySubjectRetired
      ]
      .validates(DepositsValidation.accrual)

  val listDeposits =
    Endpoint(RoutePattern.GET / "api" / "deposits")
      .walletStateEndpoint(Tag)
      .summary("List deposits")
      .description(
        "Returns every subject that has deposit terms, with its next accrual and totals."
      )
      .out[List[DepositOverview]]

  val endpoints: List[ApiOperation] = List(
    getDepositTerms.operation("getDepositTerms", ApiLevel.Wallet),
    setDepositTerms.operation("setDepositTerms", ApiLevel.Wallet),
    removeDepositTerms.operation("removeDepositTerms", ApiLevel.Wallet),
    getDepositSchedule.operation("getDepositSchedule", ApiLevel.Wallet),
    recordDepositAccrual.operation("recordDepositAccrual", ApiLevel.Wallet),
    listDeposits.operation("listDeposits", ApiLevel.Wallet)
  )
}

object DepositsEndpoints extends DepositsEndpoints
