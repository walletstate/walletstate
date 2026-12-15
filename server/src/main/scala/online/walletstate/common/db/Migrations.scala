package online.walletstate.common.db

import org.flywaydb.core.Flyway
import zio.*

import javax.sql.DataSource

final case class MigrationFailed(module: String, cause: Throwable)
    extends Exception(s"Migrations of module '$module' failed: ${cause.getMessage}", cause)

final case class Migrations(dataSource: DataSource, completed: Ref[Boolean]) {

  // Each module keeps its own history table, so its schema can later move to its own database.
  def migrate(modules: List[String]): IO[MigrationFailed, Unit] =
    ZIO.foreachDiscard(modules)(migrateModule) *> completed.set(true)

  def isCompleted: UIO[Boolean] = completed.get

  private def migrateModule(module: String): IO[MigrationFailed, Unit] =
    ZIO.attemptBlocking {
      Flyway
        .configure()
        .dataSource(dataSource)
        .locations(s"classpath:db/migration/$module")
        .table(s"schema_history_$module")
        .baselineOnMigrate(true)
        .baselineVersion("0")
        .failOnMissingLocations(false)
        .load()
        .migrate()
    }.unit
      .mapError(MigrationFailed(module, _))
      .tapError(e => ZIO.logErrorCause(e.getMessage, Cause.fail(e.cause)))
}

object Migrations {
  val layer: ZLayer[DataSource, Nothing, Migrations] =
    ZLayer(Ref.make(false).flatMap(ref => ZIO.serviceWith[DataSource](Migrations(_, ref))))
}
