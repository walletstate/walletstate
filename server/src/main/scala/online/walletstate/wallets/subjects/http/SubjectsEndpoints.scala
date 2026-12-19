package online.walletstate.wallets.subjects.http

import online.walletstate.wallets.api.SubjectId
import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.icons.api.IconNotFound
import online.walletstate.wallets.subjects.db.SubjectReport
import online.walletstate.wallets.subjects.domain.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait SubjectsEndpoints extends WalletStateEndpoints {
  private val Tag = "Subjects"

  val listSubjects =
    Endpoint(RoutePattern.GET / "api" / "subjects")
      .walletStateEndpoint(Tag)
      .summary("List subjects")
      .description(
        "Returns the subjects of the wallet: the objects that money goes to or comes from (a flat, a car, a loan, a holding). Subject ids are put on postings and used in reports."
      )
      .out[List[SubjectView]]

  val createSubject =
    Endpoint(RoutePattern.POST / "api" / "subjects")
      .walletStateEndpoint(Tag)
      .summary("Create a subject")
      .description(
        "Creates a subject in a subject folder, optionally linked to a wallet asset or a holding account. Names are unique among siblings."
      )
      .in[CreateSubjectBody]
      .out[SubjectView](Status.Created)
      .errors[SubjectFolderNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLimitReached | IconNotFound]
      .validates(SubjectsValidation.create)

  val updateSubject =
    Endpoint(RoutePattern.PUT / "api" / "subjects" / SubjectId.path("subjectId"))
      .walletStateEndpoint(Tag)
      .summary("Update a subject")
      .description(
        "Replaces the name, link, icon and tags of a subject. A link that is in use cannot be changed."
      )
      .in[UpdateSubjectBody]
      .out[SubjectView]
      .errors[SubjectNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLinkLocked | IconNotFound]
      .validates(SubjectsValidation.update)

  val moveSubject =
    Endpoint(RoutePattern.POST / "api" / "subjects" / SubjectId.path("subjectId") / "move")
      .walletStateEndpoint(Tag)
      .summary("Move a subject")
      .description(
        "Moves a subject to another subject folder or to the top level, at a given position."
      )
      .in[MoveSubjectBody]
      .out[SubjectView]
      .errors[SubjectNotFound | SubjectFolderNotFound]
      .validates(SubjectsValidation.move)

  val retireSubject =
    Endpoint(RoutePattern.POST / "api" / "subjects" / SubjectId.path("subjectId") / "retire")
      .walletStateEndpoint(Tag)
      .summary("Retire a subject")
      .description(
        "Hides a subject from new postings while its history stays. Use reactivateSubject to restore it."
      )
      .out[SubjectView]
      .errors[SubjectNotFound]

  val reactivateSubject =
    Endpoint(RoutePattern.POST / "api" / "subjects" / SubjectId.path("subjectId") / "reactivate")
      .walletStateEndpoint(Tag)
      .summary("Reactivate a subject")
      .description(
        "Makes a retired subject available for new postings again."
      )
      .out[SubjectView]
      .errors[SubjectNotFound]

  val getSubjectReport =
    Endpoint(RoutePattern.GET / "api" / "subjects" / SubjectId.path("subjectId") / "report")
      .walletStateEndpoint(Tag)
      .summary("Report on a subject")
      .description(
        "Totals of the postings that carry the subject over a period (period, or from and to), by account and asset. Dates follow the wallet's time zone; amounts are decimal strings in each asset's units."
      )
      .query(HttpCodec.query[ReportQuery])
      .out[SubjectReport]
      .errors[SubjectNotFound]
      .validates(SubjectsValidation.report)

  val endpoints: List[ApiOperation] = List(
    listSubjects.operation("listSubjects", ApiLevel.Wallet),
    createSubject.operation("createSubject", ApiLevel.Wallet),
    updateSubject.operation("updateSubject", ApiLevel.Wallet),
    moveSubject.operation("moveSubject", ApiLevel.Wallet),
    retireSubject.operation("retireSubject", ApiLevel.Wallet),
    reactivateSubject.operation("reactivateSubject", ApiLevel.Wallet),
    getSubjectReport.operation("getSubjectReport", ApiLevel.Wallet)
  )
}

object SubjectsEndpoints extends SubjectsEndpoints
