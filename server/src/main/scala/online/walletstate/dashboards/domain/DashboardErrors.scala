package online.walletstate.dashboards.domain

import online.walletstate.common.errors.*

sealed trait DashboardError extends AppError

final case class DashboardNotFound(id: DashboardId) extends DashboardError, NotFound {
  def message: String = s"Dashboard ${id.toLong} not found"
}

final case class DashboardVersionConflict(id: DashboardId, current: Int) extends DashboardError, Conflict {
  def message: String = s"Dashboard ${id.toLong} is at version $current: read it again and repeat the change"
}

final case class DashboardCardNotStored(id: DashboardId, place: Int) extends DashboardError, Invalid {
  def message: String = s"Dashboard ${id.toLong} has no stored card at place $place"
}

final case class DashboardLimitReached(limit: Int) extends DashboardError, Conflict {
  def message: String = s"A wallet has at most $limit dashboards"
}
