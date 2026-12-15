package online.walletstate.wallets.subjects.http

import online.walletstate.common.values.TagInput
import online.walletstate.wallets.folders.domain.FolderId
import online.walletstate.wallets.subjects.domain.SubjectLink
import zio.schema.{DeriveSchema, Schema}

final case class CreateSubjectBody(folder: Option[FolderId], name: String, link: Option[SubjectLink], icon: Option[String], tags: List[TagInput])

object CreateSubjectBody {
  given Schema[CreateSubjectBody] = DeriveSchema.gen[CreateSubjectBody]
}

final case class UpdateSubjectBody(name: String, link: Option[SubjectLink], icon: Option[String], tags: List[TagInput])

object UpdateSubjectBody {
  given Schema[UpdateSubjectBody] = DeriveSchema.gen[UpdateSubjectBody]
}

final case class MoveSubjectBody(folder: Option[FolderId], index: Int)

object MoveSubjectBody {
  given Schema[MoveSubjectBody] = DeriveSchema.gen[MoveSubjectBody]
}

/** The query of `GET /api/subjects/{subjectId}/report`. */
final case class ReportQuery(period: String, from: Option[String], to: Option[String])

object ReportQuery {
  given Schema[ReportQuery] = DeriveSchema.gen[ReportQuery]
}
