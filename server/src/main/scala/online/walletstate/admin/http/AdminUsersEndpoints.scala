package online.walletstate.admin.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.common.ids.UserId
import online.walletstate.common.validation.Validator
import online.walletstate.users.api.*
import zio.http.*
import zio.http.endpoint.Endpoint

object AdminUsersValidation {
  val setPassword: Validator[SetPassword, Password] =
    Validator.field("newPassword", (b: SetPassword) => b.newPassword, Password.constraint)
}

trait AdminUsersEndpoints extends WalletStateEndpoints {
  private val Tag = "Admin"

  val listUsers =
    Endpoint(RoutePattern.GET / "api" / "admin" / "users")
      .walletStateEndpoint(Tag)
      .out[List[User]]

  val setUserRole =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "users" / UserId.path("userId") / "role")
      .walletStateEndpoint(Tag)
      .in[SetRole]
      .out[User]
      .errors[UserNotFound | LastAdmin]

  val setUserPassword =
    Endpoint(RoutePattern.POST / "api" / "admin" / "users" / UserId.path("userId") / "password")
      .walletStateEndpoint(Tag)
      .in[SetPassword]
      .out[Unit](Status.NoContent)
      .errors[UserNotFound | OwnPasswordReset]
      .validates(AdminUsersValidation.setPassword)

  val endpoints: List[ApiOperation] = List(
    listUsers.operation("listUsers", ApiLevel.Admin, tool = false),
    setUserRole.operation("setUserRole", ApiLevel.Admin, tool = false),
    setUserPassword.operation("setUserPassword", ApiLevel.Admin, tool = false)
  )
}

object AdminUsersEndpoints extends AdminUsersEndpoints
