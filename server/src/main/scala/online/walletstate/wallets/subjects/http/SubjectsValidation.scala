package online.walletstate.wallets.subjects.http

import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.folders.domain.FolderId
import online.walletstate.wallets.subjects.db.{ReportFilter, ReportPeriod}
import online.walletstate.wallets.subjects.domain.*
import zio.prelude.Validation

import java.time.LocalDate
import scala.util.Try

object SubjectsValidation {

  private val Date = Rule.Pattern("date")

  private val localDate: Constraint[String, LocalDate] = new Constraint[String, LocalDate] {
    val rules: List[Rule] = List(Date)

    def validate(raw: String): Validation[Rule, LocalDate] =
      Try(LocalDate.parse(raw.trim)).fold(_ => Validation.fail(Date), Validation.succeed(_))
  }

  private def passThrough[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  val create: Validator[CreateSubjectBody, NewSubject] =
    Validator(
      passThrough[CreateSubjectBody, Option[FolderId]](_.folder),
      Validator.field("name", (b: CreateSubjectBody) => b.name, SubjectName.constraint),
      Validator(
        passThrough[CreateSubjectBody, Option[SubjectLink]](_.link),
        Validator.field("icon", (b: CreateSubjectBody) => b.icon, Constraint.optional(IconId.constraint))
      )((_, _)),
      online.walletstate.common.values.Tags.validator((b: CreateSubjectBody) => b.tags)
    ) { case (folder, name, (link, icon), tags) => NewSubject(folder, name, link, icon, tags) }

  val update: Validator[UpdateSubjectBody, SubjectEdit] =
    Validator(
      Validator.field("name", (b: UpdateSubjectBody) => b.name, SubjectName.constraint),
      passThrough[UpdateSubjectBody, Option[SubjectLink]](_.link),
      Validator.field("icon", (b: UpdateSubjectBody) => b.icon, Constraint.optional(IconId.constraint)),
      online.walletstate.common.values.Tags.validator((b: UpdateSubjectBody) => b.tags)
    )(SubjectEdit.apply)

  val move: Validator[MoveSubjectBody, SubjectMove] =
    Validator(
      Validator.field("index", (b: MoveSubjectBody) => b.index, Constraint.range(0, Int.MaxValue)),
      passThrough[MoveSubjectBody, Option[FolderId]](_.folder)
    )((index, folder) => SubjectMove(folder, index))

  val report: Validator[ReportQuery, ReportFilter] =
    Validator(
      Validator.field("period", (q: ReportQuery) => q.period, ReportPeriod.constraint),
      Validator.field("from", (q: ReportQuery) => q.from, Constraint.optional(localDate)),
      Validator.field("to", (q: ReportQuery) => q.to, Constraint.optional(localDate))
    )(ReportFilter.apply).ensure[ReportQuery]("to", Rule.Pattern("range"))(q =>
      (for {
        f <- q.from.flatMap(d => Try(LocalDate.parse(d.trim)).toOption); t <- q.to.flatMap(d => Try(LocalDate.parse(d.trim)).toOption)
      } yield !f.isAfter(t))
        .getOrElse(true)
    )
}
