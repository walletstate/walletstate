package online.walletstate.dashboards.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.dashboards.domain.DashboardView
import online.walletstate.dashboards.service.DashboardsService
import zio.http.*

final case class DashboardsRoutes(dashboards: DashboardsService) extends WalletStateRoutes, DashboardsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listDashboards.implement(_ => dashboards.list.map(_.map(DashboardView.of))),
    createDashboard.implement { body =>
      for {
        data      <- DashboardsValidation.create.validate(body)
        dashboard <- dashboards.create(data)
      } yield DashboardView.of(dashboard)
    },
    updateDashboard.implement { (id, body) =>
      for {
        edit      <- DashboardsValidation.update.validate(body)
        dashboard <- dashboards.update(id, edit)
      } yield DashboardView.of(dashboard)
    },
    moveDashboard.implement { (id, body) =>
      for {
        index <- DashboardsValidation.move.validate(body)
        moved <- dashboards.move(id, index)
      } yield moved.map(DashboardView.of)
    },
    deleteDashboard.implement(id => dashboards.delete(id))
  )
}
