package online.walletstate.users.http

import online.walletstate.auth.AuthCookies
import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.users.api.Password
import online.walletstate.users.domain.PasswordChange
import online.walletstate.users.service.UsersService
import zio.*
import zio.http.*

final case class UsersRoutes(users: UsersService) extends WalletStateRoutes, UsersEndpoints {

  override val publicRoutes: Routes[Any, Response] = Routes(
    options.implement(_ => users.options),
    register.implement { (body, proto) =>
      for {
        newUser  <- UsersValidation.register.validate(body)
        signedIn <- users.register(newUser)
        response <- AuthCookies.withCookie(proto)(signedIn.session, signedIn.token)
      } yield response
    },
    signIn.implement { (body, proto) =>
      for {
        signedIn <- users.signIn(body)
        response <- AuthCookies.withCookie(proto)(signedIn.session, signedIn.token)
      } yield response
    },
    signOut.implement(proto => ZIO.succeed(AuthCookies.clear(AuthCookies.isSecure(proto))))
  )

  override val userRoutes: Routes[UserContext, Response] = Routes(
    session.implement(_ => users.session),
    updateProfile.implement(body =>
      for {
        change  <- UsersValidation.updateProfile.validate(body)
        updated <- users.updateProfile(change)
      } yield updated
    ),
    changePassword.implement { (body, proto) =>
      for {
        next  <- UsersValidation.changePassword.validate(body)
        token <- users.changePassword(PasswordChange(Password.unchecked(body.currentPassword), next))
        now   <- Clock.instant
      } yield AuthCookies.set(token, now, AuthCookies.isSecure(proto))
    }
  )
}
