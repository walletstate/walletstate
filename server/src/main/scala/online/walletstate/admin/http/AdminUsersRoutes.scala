package online.walletstate.admin.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.users.api.UserAdministration
import zio.http.*

final case class AdminUsersRoutes(users: UserAdministration) extends WalletStateRoutes, AdminUsersEndpoints {

  override val adminRoutes: Routes[UserContext, Response] = Routes(
    listUsers.implement(_ => users.list),
    setUserRole.implement((id, body) => users.setRole(id, body.role)),
    setUserPassword.implement { (id, body) =>
      for {
        password <- AdminUsersValidation.setPassword.validate(body)
        _        <- users.setPassword(id, password)
      } yield ()
    }
  )
}
