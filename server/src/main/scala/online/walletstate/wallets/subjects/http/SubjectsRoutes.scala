package online.walletstate.wallets.subjects.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.subjects.domain.SubjectView
import online.walletstate.wallets.subjects.service.SubjectsService
import zio.http.*

final case class SubjectsRoutes(subjects: SubjectsService) extends WalletStateRoutes, SubjectsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listSubjects.implement(_ => subjects.list.map(_.map(SubjectView.of))),
    createSubject.implement { body =>
      for {
        data    <- SubjectsValidation.create.validate(body)
        subject <- subjects.create(data)
      } yield SubjectView.of(subject)
    },
    updateSubject.implement { (id, body) =>
      for {
        edit    <- SubjectsValidation.update.validate(body)
        subject <- subjects.update(id, edit)
      } yield SubjectView.of(subject)
    },
    moveSubject.implement { (id, body) =>
      for {
        to      <- SubjectsValidation.move.validate(body)
        subject <- subjects.move(id, to)
      } yield SubjectView.of(subject)
    },
    retireSubject.implement(id => subjects.retire(id).map(SubjectView.of)),
    reactivateSubject.implement(id => subjects.reactivate(id).map(SubjectView.of)),
    getSubjectReport.implement { (id, query) =>
      for {
        filter <- SubjectsValidation.report.validate(query)
        report <- subjects.report(id, filter)
      } yield report
    }
  )
}
