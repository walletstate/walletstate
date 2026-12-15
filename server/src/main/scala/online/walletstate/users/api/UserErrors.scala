package online.walletstate.users.api

import online.walletstate.common.errors.*
import online.walletstate.common.ids.UserId

sealed trait UserAdminError extends AppError

final case class UserNotFound(id: UserId) extends UserAdminError, NotFound {
  def message: String = s"User ${id.toLong} not found"
}

final case class LastAdmin() extends UserAdminError, Conflict {
  def message: String = "The last administrator cannot lose the role"
}

final case class OwnPasswordReset() extends UserAdminError, Conflict {
  def message: String = "Change your own password on the profile"
}
