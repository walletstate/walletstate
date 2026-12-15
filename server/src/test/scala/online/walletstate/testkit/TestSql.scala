package online.walletstate.testkit

import online.walletstate.common.db.DbConfig
import zio.*

import org.postgresql.util.PSQLException

import java.sql.{Connection, DriverManager}

/**
 * Raw SQL against the test database: as the superuser (RLS bypassed) to verify writes, or as the application role with tenant variables set, to check
 * what RLS lets a transaction see.
 */
object TestSql {

  private def connect(config: ULayer[DbConfig]): Task[Connection] =
    ZIO.serviceWithZIO[DbConfig](c =>
      ZIO.attemptBlocking(DriverManager.getConnection(c.jdbcUrl, c.user, c.password.stringValue))
    )
      .provideLayer(config)

  private def query(conn: Connection, sql: String): List[String] = {
    val rs  = conn.createStatement().executeQuery(sql)
    val out = List.newBuilder[String]
    while (rs.next()) out += rs.getString(1)
    out.result()
  }

  def strings(sql: String): Task[List[String]] =
    ZIO.acquireReleaseWith(connect(TestPostgres.superuserConfig))(c => ZIO.succeed(c.close()))(c =>
      ZIO.attemptBlocking(query(c, sql))
    )

  def count(table: String): Task[Int] = strings(s"SELECT count(*) FROM $table").map(_.head.toInt)

  def execute(sql: String): Task[Unit] =
    ZIO.acquireReleaseWith(connect(TestPostgres.superuserConfig))(c => ZIO.succeed(c.close()))(c =>
      ZIO.attemptBlocking(c.createStatement().execute(sql)).unit
    )

  /** As the application role in one transaction with `settings` (e.g. `app.wallet_id`) set locally. */
  def asApp(settings: Map[String, String])(sql: String): Task[List[String]] =
    ZIO.acquireReleaseWith(connect(TestPostgres.appConfig))(c => ZIO.succeed(c.close()))(c =>
      ZIO.attemptBlocking {
        c.setAutoCommit(false)
        try {
          settings.foreach { case (k, v) =>
            val st = c.prepareStatement("SELECT set_config(?, ?, true)")
            st.setString(1, k); st.setString(2, v); st.executeQuery()
          }
          query(c, sql)
        } finally c.rollback()
      }
    )

  /** What the database named when it refused a statement: the SQLSTATE and the violated constraint, if any. */
  final case class Refusal(state: String, constraint: Option[String])

  def foreignKey(constraint: String): Refusal = Refusal("23503", Some(constraint))

  val NotNullViolation = "23502"

  /** The SQLSTATE of a refusal by row level security. */
  val PolicyViolation = "42501"

  /**
   * Runs one statement as the application role in a transaction with `settings` that is rolled back, so a good and a bad row can be tried against the
   * same data: None when the database accepts it, the refusal otherwise.
   */
  def refusal(settings: Map[String, String])(sql: String): Task[Option[Refusal]] =
    ZIO.acquireReleaseWith(connect(TestPostgres.appConfig))(c => ZIO.succeed(c.close()))(c =>
      ZIO.attemptBlocking {
        c.setAutoCommit(false)
        try {
          settings.foreach { case (k, v) =>
            val st = c.prepareStatement("SELECT set_config(?, ?, true)")
            st.setString(1, k); st.setString(2, v); st.executeQuery()
          }
          c.createStatement().execute(sql)
          None
        } catch {
          case e: PSQLException => Some(Refusal(e.getSQLState, Option(e.getServerErrorMessage).flatMap(m => Option(m.getConstraint))))
        } finally c.rollback()
      }
    )

  /** Executes a script as the application role in one committed transaction with no tenant variable set, as Flyway runs a migration. */
  def executeAsApp(sql: String): Task[Unit] =
    ZIO.acquireReleaseWith(connect(TestPostgres.appConfig))(c => ZIO.succeed(c.close()))(c =>
      ZIO.attemptBlocking {
        c.setAutoCommit(false)
        try {
          c.createStatement().execute(sql)
          c.commit()
        } catch { case e: Throwable => c.rollback(); throw e }
      }
    )

  /**
   * Runs `zio` while a separate transaction holds the advisory lock of the wallet's folder tree of `kind`, so that requests started inside `zio`
   * queue behind it; the lock is released when `zio` ends.
   */
  def holdingTreeLock[R, E, A](wallet: String, kind: String)(zio: ZIO[R, E, A]): ZIO[R, Any, A] =
    ZIO.acquireReleaseWith(connect(TestPostgres.superuserConfig))(c => ZIO.succeed(c.close()))(c =>
      ZIO.acquireReleaseWith(
        ZIO.attemptBlocking {
          c.setAutoCommit(false)
          query(c, s"SELECT 1 FROM (SELECT pg_advisory_xact_lock(7350002, hashtext('$wallet:$kind'))) AS locked")
        }
      )(_ => ZIO.attemptBlocking(c.commit()).orDie)(_ => zio)
    )
}
