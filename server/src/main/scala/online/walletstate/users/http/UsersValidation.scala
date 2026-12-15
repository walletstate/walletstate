package online.walletstate.users.http

import online.walletstate.common.validation.Validator
import online.walletstate.users.api.*
import online.walletstate.users.domain.*

object UsersValidation {

  val register: Validator[Register, NewUser] = Validator(
    Validator.field("username", (r: Register) => r.username, Username.constraint),
    Validator.field("displayName", (r: Register) => r.displayName, DisplayName.constraint),
    Validator.field("password", (r: Register) => r.password, Password.constraint)
  )(NewUser.apply)

  val updateProfile: Validator[UpdateProfile, ProfileChange] = Validator(
    Validator.field("username", (r: UpdateProfile) => r.username, Username.constraint),
    Validator.field("displayName", (r: UpdateProfile) => r.displayName, DisplayName.constraint)
  )(ProfileChange.apply)

  val changePassword: Validator[ChangePassword, Password] =
    Validator.field("newPassword", (r: ChangePassword) => r.newPassword, Password.constraint)
}
