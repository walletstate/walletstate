package online.walletstate.wallets.analytics.domain

import online.walletstate.common.errors.*

sealed trait AnalyticsError extends AppError

final case class SeriesTooLong(points: Int, limit: Int) extends AnalyticsError, Invalid {
  def message: String = s"The series would have $points points, at most $limit are allowed"
}
