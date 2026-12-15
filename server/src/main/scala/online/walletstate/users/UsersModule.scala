package online.walletstate.users

import online.walletstate.auth.{AdminAccess, AuthConfig, TokenRevocation, TokenService}
import online.walletstate.common.WalletStateModule
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.common.ids.IdGenerator
import online.walletstate.users.api.UserAdministration
import online.walletstate.users.http.UsersRoutes
import online.walletstate.users.service.{AdminBootstrap, PasswordHasher, UserAdministrationLive, UsersConfig, UsersServiceLive}
import zio.*

final case class UsersModule(http: UsersRoutes, bootstrap: AdminBootstrap) extends WalletStateModule {
  val migrations: Option[String]      = Some(UsersModule.Migrations)
  val routes: List[WalletStateRoutes] = List(http)

  override def afterMigrations: UIO[Unit] = bootstrap.run
}

object UsersModule {
  val Migrations = "users"

  type Provided = UsersModule & AdminAccess & TokenRevocation & UserAdministration

  /** The module and its services as the auth middleware's `AdminAccess` and `TokenRevocation` and the administration `admin` uses. */
  val layer: ZLayer[WalletStateQuill & IdGenerator & TokenService & AuthConfig, Config.Error, Provided] =
    ZLayer.makeSome[WalletStateQuill & IdGenerator & TokenService & AuthConfig, Provided](
      UsersConfig.layer,
      PasswordHasher.layer,
      UsersServiceLive.layer,
      UserAdministrationLive.layer,
      AdminBootstrap.layer,
      ZLayer.fromFunction(UsersRoutes.apply),
      ZLayer.fromFunction(UsersModule.apply)
    )
}
