package online.walletstate.dashboards.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.dashboards.db.DashboardsQueries
import online.walletstate.dashboards.domain.*
import zio.*

trait DashboardsService {

  /** The wallet's dashboards in their order. */
  def list: WalletIO[Nothing, List[Dashboard]]
  def create(data: NewDashboard): WalletIO[DashboardLimitReached, Dashboard]
  def update(id: DashboardId, edit: DashboardEdit): WalletIO[DashboardNotFound | DashboardVersionConflict, Dashboard]

  /** Moves a dashboard to `index` and returns every dashboard of the wallet in the new order. */
  def move(id: DashboardId, index: Int): WalletIO[DashboardNotFound, List[Dashboard]]
  def delete(id: DashboardId): WalletIO[DashboardNotFound, Unit]
}

final case class DashboardsServiceLive(quill: WalletStateQuill, ids: IdGenerator) extends DashboardsService, DashboardsQueries {

  def list: WalletIO[Nothing, List[Dashboard]] = quill.inWallet(allDashboards).orDie

  def create(data: NewDashboard): WalletIO[DashboardLimitReached, Dashboard] =
    for {
      ctx       <- ZIO.service[WalletContext]
      id        <- ids.next[DashboardId]
      dashboard <- quill.inWallet[Any, DashboardLimitReached, Dashboard](
        for {
          _     <- lockDashboards.orDie
          count <- allDashboards.orDie.map(_.size)
          _     <- ZIO.fail(DashboardLimitReached(Dashboard.MaxDashboards)).when(count >= Dashboard.MaxDashboards)
          created = Dashboard(id, ctx.wallet, data.name, count, Dashboard.FirstVersion, data.cards)
          _ <- insertDashboard(created).orDie
        } yield created
      )
    } yield dashboard

  def update(id: DashboardId, edit: DashboardEdit): WalletIO[DashboardNotFound | DashboardVersionConflict, Dashboard] =
    quill.inWallet[Any, DashboardNotFound | DashboardVersionConflict, Dashboard](
      for {
        changed <- updateDashboardRow(id, edit.version, edit.name, edit.cards).orDie
        current <- dashboardById(id).orDie
        result  <- current match {
          case None                    => ZIO.fail(DashboardNotFound(id))
          case Some(d) if changed == 0 => ZIO.fail(DashboardVersionConflict(id, d.version))
          case Some(d)                 => ZIO.succeed(d)
        }
      } yield result
    )

  def move(id: DashboardId, index: Int): WalletIO[DashboardNotFound, List[Dashboard]] =
    quill.inWallet[Any, DashboardNotFound, List[Dashboard]](
      for {
        _      <- lockDashboards.orDie
        before <- allDashboards.orDie
        after  <- ZIO.fromOption(Dashboard.moved(before, id, index)).orElseFail(DashboardNotFound(id))
        _      <- renumber(before, after)
        // An update takes no lock and may have committed since `before` was read: the answer is read again.
        fresh <- allDashboards.orDie
      } yield fresh
    )

  def delete(id: DashboardId): WalletIO[DashboardNotFound, Unit] =
    quill.inWallet[Any, DashboardNotFound, Unit](
      for {
        _      <- lockDashboards.orDie
        before <- allDashboards.orDie
        _      <- ZIO.fail(DashboardNotFound(id)).unless(before.exists(_.id == id))
        _      <- deleteDashboardRow(id).orDie
        _      <- renumber(before, Dashboard.removed(before, id))
      } yield ()
    )

  private def renumber(before: List[Dashboard], after: List[Dashboard]): UIO[Unit] = {
    val old = before.map(d => d.id -> d.idx).toMap
    ZIO.foreachDiscard(after.filter(d => !old.get(d.id).contains(d.idx)))(d => placeDashboardRow(d.id, d.idx).orDie)
  }
}

object DashboardsServiceLive {
  val layer = ZLayer.fromFunction(DashboardsServiceLive.apply)
}
