package online.walletstate.common

import online.walletstate.common.context.{TokenType, WalletContext}
import online.walletstate.common.db.*
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.testkit.TestPostgres
import online.walletstate.testkit.probe.*
import org.flywaydb.core.Flyway
import zio.*
import zio.test.*

import javax.sql.DataSource

object PersistenceSpec extends ZIOSpecDefault {

  private val walletA = WalletId.fromLong(100L)
  private val walletB = WalletId.fromLong(200L)

  private def ctx(wallet: WalletId) =
    ZLayer.succeed(WalletContext(UserId.fromLong(1L), wallet, TokenType.Cookie, java.time.Instant.EPOCH, java.time.Instant.EPOCH))

  private def inWallet[E, A](wallet: WalletId)(zio: ZIO[WalletStateQuill, E, A]) =
    ZIO.serviceWithZIO[WalletStateQuill](_.inWallet(zio)).provideSome[WalletStateQuill](ctx(wallet))

  private def global[E, A](zio: ZIO[WalletStateQuill, E, A]) = ZIO.serviceWithZIO[WalletStateQuill](_.global(zio))

  private def execute(statement: String) = ZIO.serviceWithZIO[DataSource](ds =>
    ZIO.attemptBlocking {
      val conn = ds.getConnection
      try conn.createStatement().execute(statement)
      finally conn.close()
    }.unit
  )

  // The database of the `releaseprobe` module as an earlier server left it: the files of `folder` up to `target`, and one row.
  private def earlierDatabase(folder: String, target: String) =
    ZIO.addFinalizer(execute("DROP TABLE IF EXISTS release_probes, schema_history_releaseprobe").orDie) *>
      ZIO.serviceWithZIO[DataSource](ds =>
        ZIO.attemptBlocking(
          Flyway
            .configure()
            .dataSource(ds)
            .locations(s"classpath:db/migration/$folder")
            .table("schema_history_releaseprobe")
            .baselineOnMigrate(true)
            .baselineVersion("0")
            .target(target)
            .load()
            .migrate()
        )
      ) *> execute("INSERT INTO release_probes (id) VALUES (7)")

  private val seed =
    inWallet(walletA)(ProbeRepo.insert(RlsProbe(walletA, ProbeId.fromLong(1L), "a"))) *>
      inWallet(walletB)(ProbeRepo.insert(RlsProbe(walletB, ProbeId.fromLong(2L), "b")))

  def spec =
    (suite("Persistence and tenant isolation")(
      test("Quill reads and writes opaque ids against Postgres") {
        val note = ProbeNote(ProbeId.fromLong(118079435134992384L), "hello")
        for {
          _     <- global(ProbeRepo.insertNote(note))
          found <- global(ProbeRepo.noteById(note.id))
        } yield assertTrue(found.contains(note))
      },
      test("empty database is migrated with one history table per module") {
        for {
          tables <- ProbeRepo.catalog("SELECT tablename FROM pg_tables WHERE tablename LIKE 'schema_history_%'")
        } yield assertTrue(tables.toSet == TestPostgres.Modules.map(m => s"schema_history_$m").toSet)
      },
      test("failed migration stops with the module and migration named") {
        for {
          ds    <- ZIO.service[DataSource]
          ref   <- Ref.make(false)
          error <- Migrations(ds, ref).migrate(List("brokenprobe")).flip
          done  <- ref.get
        } yield assertTrue(error.module == "brokenprobe", error.getMessage.contains("V1__broken"), !done)
      },
      test("a newer release upgrades an older database in version order and keeps its rows") {
        ZIO.scoped(for {
          _     <- earlierDatabase("releaseprobe", "0.2.0")
          ds    <- ZIO.service[DataSource]
          ref   <- Ref.make(false)
          _     <- Migrations(ds, ref).migrate(List("releaseprobe"))
          names <- ProbeRepo.catalog("SELECT name FROM release_probes WHERE id = 7")
        } yield assertTrue(names == List("kept")))
      },
      test("a database from before versioning by release stops the migration") {
        ZIO.scoped(for {
          _       <- earlierDatabase("beforereleases", "1")
          ds      <- ZIO.service[DataSource]
          ref     <- Ref.make(false)
          error   <- Migrations(ds, ref).migrate(List("releaseprobe")).flip
          done    <- ref.get
          applied <- ProbeRepo.catalog("SELECT version FROM schema_history_releaseprobe WHERE type = 'SQL'")
        } yield assertTrue(error.module == "releaseprobe", !done, applied == List("1")))
      },
      test("another wallet's rows are invisible") {
        for {
          _    <- seed
          rows <- inWallet(walletA)(ProbeRepo.all)
        } yield assertTrue(rows.map(_.walletId) == List(walletA))
      },
      test("writing into another wallet is rejected") {
        for {
          exit <- inWallet(walletA)(ProbeRepo.insert(RlsProbe(walletB, ProbeId.fromLong(3L), "x"))).exit
        } yield assertTrue(exit.causeOption.exists(_.squash.getMessage.contains("row-level security")))
      },
      test("no wallet set means no rows") {
        for {
          _    <- seed
          rows <- global(ProbeRepo.all)
        } yield assertTrue(rows.isEmpty)
      },
      test("wallet variable does not leak between pooled transactions") {
        val singleConnection =
          ZLayer.make[WalletStateQuill](
            TestPostgres.singleConnectionConfig,
            WalletStateQuill.dataSource,
            WalletStateQuill.layer
          )
        (for {
          _     <- seed
          a     <- inWallet(walletA)(ProbeRepo.all)
          after <- global(ProbeRepo.all)
        } yield assertTrue(a.size == 1, after.isEmpty)).provide(singleConnection)
      },
      test("every wallet-scoped table has RLS enabled and forced") {
        for {
          unprotected <- ProbeRepo.catalog(
            """SELECT c.relname FROM pg_class c
                            JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
                            JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'wallet_id' AND NOT a.attisdropped
                            WHERE c.relkind = 'r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
                            AND c.relname NOT IN ('wallets', 'wallet_users', 'wallet_invites', 'access_tokens')"""
          )
          scoped <- ProbeRepo.catalog(
            """SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
                       WHERE a.attname = 'wallet_id' AND c.relkind = 'r'"""
          )
        } yield assertTrue(unprotected.isEmpty, scoped.contains("rls_probes"))
      },
      test("user and registry tables have no RLS") {
        for {
          secured <- ProbeRepo.catalog(
            """SELECT relname FROM pg_class
                       WHERE relkind = 'r' AND relname IN ('users', 'user_credentials', 'wallets', 'wallet_users', 'wallet_invites', 'access_tokens')
                         AND (relrowsecurity OR relforcerowsecurity)"""
          )
          present <- ProbeRepo.catalog(
            "SELECT relname FROM pg_class WHERE relkind = 'r' AND relname IN ('users', 'user_credentials', 'wallets', 'wallet_users', 'wallet_invites', 'access_tokens')"
          )
        } yield assertTrue(secured.isEmpty, present.size == 6)
      },
      test("application role passes the role check") {
        for {
          exit <- RoleCheck.verify.exit
        } yield assertTrue(exit.isSuccess)
      },
      test("privileged database role is refused") {
        for {
          error <- RoleCheck.verify
            .provide(TestPostgres.superuserConfig, WalletStateQuill.dataSource, WalletStateQuill.layer)
            .flip
        } yield assertTrue(error.getMessage.contains("row-level security would be bypassed"))
      }
    ) @@ TestPostgres.isolated @@ TestAspect.sequential).provideShared(TestPostgres.layer.orDie)
}
