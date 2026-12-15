package online.walletstate.system

import online.walletstate.common.db.Migrations
import online.walletstate.common.http.{ApiOperation, WalletStateRoutes}
import zio.*
import zio.http.*

import javax.sql.DataSource

final case class HealthCheck(dataSource: DataSource, migrations: Migrations) {

  def ready: UIO[Boolean] = (migrations.isCompleted <&> databaseReachable).map(_ && _)

  private def databaseReachable: UIO[Boolean] =
    ZIO
      .attemptBlocking {
        val connection = dataSource.getConnection
        try connection.isValid(2)
        finally connection.close()
      }
      .timeout(3.seconds)
      .map(_.getOrElse(false))
      .orElseSucceed(false)
}

object HealthCheck {
  val layer: ZLayer[DataSource & Migrations, Nothing, HealthCheck] = ZLayer.fromFunction(HealthCheck(_, _))
}

object BuildVersion {
  val value: String =
    Option(getClass.getResourceAsStream("/walletstate-version.txt"))
      .map(s =>
        try new String(s.readAllBytes()).trim
        finally s.close()
      )
      .getOrElse("unknown")
}

/** Health and version for probes and the web footer; outside the API contract (not in OpenAPI). */
final case class SystemRoutes(health: HealthCheck) extends WalletStateRoutes {
  import SystemRoutes.status

  val endpoints: List[ApiOperation] = Nil

  override val publicRoutes: Routes[Any, Response] =
    Routes(
      Method.GET / "health" / "live"  -> handler(status("up", Status.Ok)),
      Method.GET / "health" / "ready" -> handler {
        health.ready.map(ok => if (ok) status("ready", Status.Ok) else status("not-ready", Status.ServiceUnavailable))
      },
      Method.GET / "version" -> handler(Response.json(s"""{"version":"${BuildVersion.value}"}"""))
    )
}

object SystemRoutes {
  private def status(value: String, code: Status) = Response.json(s"""{"status":"$value"}""").status(code)
}
