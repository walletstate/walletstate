package online.walletstate.users.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.users.api.*
import online.walletstate.users.domain.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait UsersEndpoints extends WalletStateEndpoints {
  private val Tag     = "Auth"
  private val UserTag = "Users"

  val options =
    Endpoint(RoutePattern.GET / "api" / "auth" / "options")
      .walletStateEndpoint(Tag)
      .out[AuthOptions]

  val register =
    Endpoint(RoutePattern.POST / "api" / "auth" / "register")
      .walletStateEndpoint(Tag)
      .in[Register]
      .out[Session](Status.Created)
      .setsAuthCookie
      .errors[UsernameTaken | RegistrationClosed]
      .validates(UsersValidation.register)

  val signIn =
    Endpoint(RoutePattern.POST / "api" / "auth" / "sign-in")
      .walletStateEndpoint(Tag)
      .in[SignIn]
      .out[Session]
      .setsAuthCookie
      .errors[InvalidCredentials]

  val signOut =
    Endpoint(RoutePattern.POST / "api" / "auth" / "sign-out")
      .walletStateEndpoint(Tag)
      .out[Unit](Status.NoContent)
      .setsAuthCookie

  val session =
    Endpoint(RoutePattern.GET / "api" / "auth" / "session")
      .walletStateEndpoint(Tag)
      .out[Session]

  val updateProfile =
    Endpoint(RoutePattern.PUT / "api" / "users" / "me")
      .walletStateEndpoint(UserTag)
      .in[UpdateProfile]
      .out[User]
      .errors[UsernameTaken]
      .validates(UsersValidation.updateProfile)

  val changePassword =
    Endpoint(RoutePattern.POST / "api" / "users" / "me" / "password")
      .walletStateEndpoint(UserTag)
      .in[ChangePassword]
      .out[Unit](Status.NoContent)
      .setsAuthCookie
      .errors[InvalidCredentials]
      .validates(UsersValidation.changePassword)

  val endpoints: List[ApiOperation] = List(
    options.operation("getAuthOptions", ApiLevel.Public),
    register.operation("register", ApiLevel.Public),
    signIn.operation("signIn", ApiLevel.Public),
    signOut.operation("signOut", ApiLevel.Public),
    session.operation("getSession", ApiLevel.User),
    updateProfile.operation("updateProfile", ApiLevel.User),
    changePassword.operation("changePassword", ApiLevel.User)
  )

}

object UsersEndpoints extends UsersEndpoints
