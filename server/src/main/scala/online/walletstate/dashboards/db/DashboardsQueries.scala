package online.walletstate.dashboards.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.dashboards.domain.*
import zio.*
import zio.json.JsonCodec as ZJsonCodec
import zio.schema.Schema
import zio.schema.codec.JsonCodec

import java.sql.SQLException

trait DashboardsQueries {
  val quill: WalletStateQuill
  import quill.*

  given ZJsonCodec[List[Card]] = JsonCodec.jsonCodec(Schema[List[Card]])

  given MappedEncoding[List[Card], JsonbValue[List[Card]]] = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[List[Card]], List[Card]] = MappedEncoding(_.value)

  /**
   * Serializes the writes that count or renumber a wallet's dashboards until the transaction ends; the wallet comes from the transaction's setting.
   */
  protected def lockDashboards: IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(DashboardsQueries.LockKey)},
                                 hashtext(current_setting('app.wallet_id', true)))) AS locked""".as[Query[Int]]
      )
    ).unit

  protected def allDashboards: IO[SQLException, List[Dashboard]] = run(query[Dashboard].sortBy(_.idx))

  protected def dashboardById(id: DashboardId): IO[SQLException, Option[Dashboard]] =
    run(query[Dashboard].filter(_.id == lift(id))).map(_.headOption)

  protected def insertDashboard(d: Dashboard): IO[SQLException, Unit] = run(query[Dashboard].insertValue(lift(d))).unit

  /** Replaces the name and cards of the dashboard if it is still at `version`; the number of rows changed. */
  protected def updateDashboardRow(id: DashboardId, version: Int, name: DashboardName, cards: List[Card]): IO[SQLException, Long] =
    run(
      query[Dashboard]
        .filter(d => d.id == lift(id) && d.version == lift(version))
        .update(_.name -> lift(name), _.cards -> lift(cards), _.version -> lift(version + 1))
    )

  protected def placeDashboardRow(id: DashboardId, idx: Int): IO[SQLException, Unit] =
    run(query[Dashboard].filter(_.id == lift(id)).update(_.idx -> lift(idx))).unit

  protected def deleteDashboardRow(id: DashboardId): IO[SQLException, Unit] = run(query[Dashboard].filter(_.id == lift(id)).delete).unit
}

object DashboardsQueries {
  val LockKey: Int = 7350021
}
