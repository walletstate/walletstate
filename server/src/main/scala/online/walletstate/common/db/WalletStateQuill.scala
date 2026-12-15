package online.walletstate.common.db

import com.zaxxer.hikari.{HikariConfig, HikariDataSource}
import io.getquill.*
import io.getquill.jdbczio.Quill
import online.walletstate.common.context.WalletContext
import online.walletstate.common.ids.WalletId
import online.walletstate.common.values.EnumCompanion
import zio.*

import javax.sql.DataSource

type WalletStateNaming = CompositeNamingStrategy3[SnakeCase, PluralizedTableNames, PostgresEscape]

final class WalletStateQuill(dataSource: DataSource)
    extends Quill.Postgres[WalletStateNaming](
      NamingStrategy(SnakeCase, PluralizedTableNames, PostgresEscape),
      dataSource
    ) {
  implicit def enumEncode[E](using companion: EnumCompanion[E]): MappedEncoding[E, String] = MappedEncoding(companion.name)
  implicit def enumDecode[E](using companion: EnumCompanion[E]): MappedEncoding[String, E] = MappedEncoding { raw =>
    try companion.valueOf(raw)
    catch { case _: IllegalArgumentException => throw new IllegalStateException(s"Invalid stored ${companion.typeName}: $raw") }
  }

  /** A transaction outside any wallet: global rows and the user and wallet registries. */
  def global[R, E, A](zio: ZIO[R, E, A]): ZIO[R, E, A] =
    transaction(zio.mapError(WalletStateQuill.Abort(_))).catchAll {
      case WalletStateQuill.Abort(e) => ZIO.fail(e.asInstanceOf[E])
      case other                     => ZIO.die(other)
    }

  /** A transaction confined to the current wallet's rows. */
  def inWallet[R, E, A](zio: ZIO[R, E, A]): ZIO[R & WalletContext, E, A] =
    ZIO.serviceWithZIO[WalletContext](ctx => inNewWallet(ctx.wallet)(zio))

  /** A transaction outside any wallet that names a hook secret, so it can read the one source that has it; only the public webhook ingest. */
  def bySecret[R, E, A](secret: String)(zio: ZIO[R, E, A]): ZIO[R, E, A] =
    global(
      run(quote(sql"SELECT set_config('app.hook_secret', ${lift(secret)}, true)".as[Query[String]])).orDie *> zio
    )

  /** A transaction confined to `wallet`; only for creating a wallet and its first rows. */
  def inNewWallet[R, E, A](wallet: WalletId)(zio: ZIO[R, E, A]): ZIO[R, E, A] =
    global(
      run(quote(sql"SELECT set_config('app.wallet_id', ${lift(wallet.toLong.toString)}, true)".as[Query[String]])).orDie *> zio
    )
}

object WalletStateQuill {

  // Carries a typed domain error through Quill's Throwable-only transaction, which rolls back on it.
  private final case class Abort(error: Any) extends Throwable(null, null, false, false)

  val dataSource: ZLayer[DbConfig, Throwable, DataSource] =
    ZLayer.scoped {
      ZIO.serviceWithZIO[DbConfig] { c =>
        ZIO.acquireRelease(ZIO.attemptBlocking {
          val hc = new HikariConfig()
          hc.setJdbcUrl(c.jdbcUrl)
          hc.setUsername(c.user)
          hc.setPassword(c.password.stringValue)
          hc.setMaximumPoolSize(c.poolSize)
          hc.setPoolName("walletstate")
          new HikariDataSource(hc)
        })(ds => ZIO.attemptBlocking(ds.close()).orDie)
      }
    }

  val layer: ZLayer[DataSource, Nothing, WalletStateQuill] = ZLayer.fromFunction(new WalletStateQuill(_))
}
