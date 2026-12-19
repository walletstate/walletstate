package online.walletstate.testkit

import online.walletstate.common.db.*
import online.walletstate.icons.IconsModule
import online.walletstate.dashboards.DashboardsModule
import online.walletstate.imports.ImportsModule
import online.walletstate.marketdata.MarketDataModule
import online.walletstate.users.UsersModule
import online.walletstate.wallets.WalletsModule
import org.testcontainers.postgresql.PostgreSQLContainer
import zio.*
import zio.test.*

import java.util.concurrent.atomic.AtomicBoolean
import javax.sql.DataSource

object TestPostgres {

  val Modules: List[String] =
    List(
      UsersModule.Migrations,
      IconsModule.Migrations,
      WalletsModule.Migrations,
      ImportsModule.Migrations,
      DashboardsModule.Migrations,
      MarketDataModule.Migrations,
      "rlsprobe",
      "notesprobe"
    )

  private lazy val container: PostgreSQLContainer = {
    val c = new PostgreSQLContainer("postgres:19").withInitScript("testkit/init-app-role.sql")
    c.start()
    c
  }

  // Suites build the layer concurrently: the first migrates while the others wait for it to finish.
  private val migrated      = new AtomicBoolean(false)
  private val migrationLock = Unsafe.unsafe(implicit u => Semaphore.unsafe.make(1))

  private def config(user: String, password: String, poolSize: Int = 2): UIO[DbConfig] =
    ZIO.succeedBlocking {
      DbConfig(
        container.getHost,
        container.getFirstMappedPort,
        container.getDatabaseName,
        user,
        Config.Secret(password),
        poolSize
      )
    }

  val appConfig: ULayer[DbConfig]              = ZLayer(config("walletstate", "walletstate"))
  val superuserConfig: ULayer[DbConfig]        = ZLayer(config(container.getUsername, container.getPassword))
  val singleConnectionConfig: ULayer[DbConfig] = ZLayer(config("walletstate", "walletstate", poolSize = 1))

  private val migrateOnce: ZLayer[DataSource, Throwable, Unit] =
    ZLayer(
      migrationLock.withPermit(
        ZIO.unless(migrated.get)(
          ZIO.serviceWithZIO[DataSource](ds => Ref.make(false).flatMap(Migrations(ds, _).migrate(Modules))) *>
            ZIO.succeed(migrated.set(true))
        )
      ).unit
    )

  val layer: ZLayer[Any, Throwable, DbConfig & DataSource & WalletStateQuill] =
    ZLayer.make[DbConfig & DataSource & WalletStateQuill](
      appConfig,
      WalletStateQuill.dataSource,
      WalletStateQuill.layer
    ) >+> migrateOnce.passthrough ++ ZLayer.scoped(TestApp.clientLease)

  private val databaseLock = Unsafe.unsafe(implicit u => Semaphore.unsafe.make(1))

  /** Suites run in parallel on one database: each test gets it to itself, emptied first. */
  val isolated: TestAspect[Nothing, WalletStateQuill, Nothing, Any] =
    new TestAspect.PerTest[Nothing, WalletStateQuill, Nothing, Any] {
      def perTest[R <: WalletStateQuill, E](test: ZIO[R, TestFailure[E], TestSuccess])(implicit
          trace: Trace
      ): ZIO[R, TestFailure[E], TestSuccess] =
        databaseLock.withPermit(reset.orDie *> test)
    }

  val reset: ZIO[WalletStateQuill, Throwable, Unit] =
    ZIO.serviceWithZIO[WalletStateQuill] { quill =>
      import io.getquill.*
      import quill.*
      for {
        tables <- run(
          quote(
            sql"""SELECT tablename::text FROM pg_tables
                            WHERE schemaname = 'public' AND tablename NOT LIKE 'schema_history_%'""".as[Query[String]]
          )
        )
        _ <- ZIO.foreachDiscard(tables) { t =>
          ZIO.attemptBlocking {
            val conn = quill.ds.getConnection
            try conn.createStatement().execute(s"""TRUNCATE TABLE "$t" CASCADE""")
            finally conn.close()
          }
        }
      } yield ()
    }
}
