package online.walletstate.wallets.subjects.http

import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.api.{ApiDates, FolderId}
import online.walletstate.wallets.subjects.db.{ReportFilter, ReportPeriod}
import online.walletstate.wallets.subjects.domain.*

object SubjectsValidation {

  private val date = ApiDates.constraint

  val create: Validator[CreateSubjectBody, NewSubject] =
    Validator(
      Validator.pass[CreateSubjectBody, Option[FolderId]](_.folder),
      Validator.field("name", (b: CreateSubjectBody) => b.name, SubjectName.constraint),
      Validator.pass[CreateSubjectBody, Option[SubjectLink]](_.link),
      Validator.field("icon", (b: CreateSubjectBody) => b.icon, Constraint.optional(IconId.constraint)),
      online.walletstate.common.values.Tags.validator((b: CreateSubjectBody) => b.tags)
    )(NewSubject.apply)

  val update: Validator[UpdateSubjectBody, SubjectEdit] =
    Validator(
      Validator.field("name", (b: UpdateSubjectBody) => b.name, SubjectName.constraint),
      Validator.pass[UpdateSubjectBody, Option[SubjectLink]](_.link),
      Validator.field("icon", (b: UpdateSubjectBody) => b.icon, Constraint.optional(IconId.constraint)),
      online.walletstate.common.values.Tags.validator((b: UpdateSubjectBody) => b.tags)
    )(SubjectEdit.apply)

  val move: Validator[MoveSubjectBody, SubjectMove] =
    Validator(
      Validator.field("index", (b: MoveSubjectBody) => b.index, Constraint.range(0, Int.MaxValue)),
      Validator.pass[MoveSubjectBody, Option[FolderId]](_.folder)
    )((index, folder) => SubjectMove(folder, index))

  val report: Validator[ReportQuery, ReportFilter] =
    Validator(
      Validator.field("period", (q: ReportQuery) => q.period, ReportPeriod.constraint),
      Validator.field("from", (q: ReportQuery) => q.from, Constraint.optional(date)),
      Validator.field("to", (q: ReportQuery) => q.to, Constraint.optional(date))
    )(ReportFilter.apply).ensure[ReportQuery]("to", Rule.Pattern("range"))(q =>
      (for {
        f <- q.from.flatMap(ApiDates.parsed); t <- q.to.flatMap(ApiDates.parsed)
      } yield !f.isAfter(t))
        .getOrElse(true)
    )
}
