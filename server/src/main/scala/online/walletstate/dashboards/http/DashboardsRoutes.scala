package online.walletstate.dashboards.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.dashboards.domain.{CardContent, Dashboard, DashboardView}
import online.walletstate.dashboards.service.DashboardsService
import zio.*
import zio.http.*

final case class DashboardsRoutes(dashboards: DashboardsService) extends WalletStateRoutes, DashboardsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listDashboards.implement(_ => dashboards.list.map(_.map(view)).tap(ZIO.foreachDiscard(_)(logPlaceholders))),
    createDashboard.implement { body =>
      for {
        data      <- DashboardsValidation.create.validate(body)
        dashboard <- dashboards.create(data)
      } yield view(dashboard)
    },
    updateDashboard.implement { (id, body) =>
      for {
        edit      <- DashboardsValidation.update.validate(body)
        dashboard <- dashboards.update(id, edit)
      } yield view(dashboard)
    },
    moveDashboard.implement { (id, body) =>
      for {
        index <- DashboardsValidation.move.validate(body)
        moved <- dashboards.move(id, index)
      } yield moved.map(view)
    },
    deleteDashboard.implement(id => dashboards.delete(id))
  )

  private def view(dashboard: Dashboard): DashboardView = DashboardView.of(dashboard, DashboardsValidation.accepts)

  private def logPlaceholders(dashboard: DashboardView): UIO[Unit] =
    ZIO.foreachDiscard(dashboard.cards.map(_.content)) {
      case CardContent.Unsupported(place, storedType) =>
        ZIO.logWarning(
          s"Dashboard ${dashboard.id.toLong}: this version cannot read the card at place $place of type ${storedType.getOrElse("none")}"
        )
      case _ => ZIO.unit
    }
}
