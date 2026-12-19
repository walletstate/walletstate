package online.walletstate

import online.walletstate.admin.AdminModule
import online.walletstate.auth.*
import online.walletstate.common.config.ConfigSource
import online.walletstate.common.db.*
import online.walletstate.common.http.HttpConfig
import online.walletstate.common.ids.Snowflake
import online.walletstate.dashboards.DashboardsModule
import online.walletstate.icons.IconsModule
import online.walletstate.imports.ImportsModule
import online.walletstate.marketdata.MarketDataModule
import online.walletstate.mcp.McpModule
import online.walletstate.system.SystemModule
import online.walletstate.users.UsersModule
import online.walletstate.wallets.WalletsModule
import zio.*
import zio.http.Client
import zio.logging.backend.SLF4J

object Main extends ZIOAppDefault {

  override val bootstrap: ZLayer[ZIOAppArgs, Any, Any] =
    Runtime.removeDefaultLoggers >>> SLF4J.slf4j ++ Runtime.setConfigProvider(ConfigSource.provider)

  override def run: ZIO[Any, Nothing, ExitCode] =
    ZIO
      .serviceWithZIO[WalletStateServer](_.start)
      .provide(
        HttpConfig.layer,
        DbConfig.layer,
        AuthConfig.layer,
        Snowflake.layer,
        WalletStateQuill.dataSource,
        WalletStateQuill.layer,
        Migrations.layer,
        SystemModule.layer,
        TokenService.layer,
        AuthMiddleware.layer,
        UsersModule.layer,
        IconsModule.layer,
        WalletsModule.layer,
        ImportsModule.layer,
        DashboardsModule.layer,
        Client.default,
        MarketDataModule.layer,
        AdminModule.layer,
        McpModule.layer,
        WalletStateServer.layer
      )
      .catchAll {
        case e: Config.Error => ZIO.logError(ConfigSource.describe(e)).as(ExitCode.failure)
        case e               => ZIO.logErrorCause("Server failed to start", Cause.fail(e)).as(ExitCode.failure)
      }
}
