package online.walletstate.users.domain

import online.walletstate.common.errors.*
import online.walletstate.users.api.Username

sealed trait UserError extends AppError

final case class UsernameTaken(username: Username) extends UserError, Conflict {
  def message: String = s"Username ${username.value} is taken"
}

final case class RegistrationClosed() extends UserError, Forbidden {
  def message: String = "Registration is closed on this server"
}

final case class InvalidCredentials() extends UserError, Forbidden {
  def message: String = "Wrong username or password"
}
