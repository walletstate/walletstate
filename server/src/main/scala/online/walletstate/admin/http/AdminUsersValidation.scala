package online.walletstate.admin.http

import online.walletstate.common.validation.Validator
import online.walletstate.users.api.{Password, SetPassword}

object AdminUsersValidation {
  val setPassword: Validator[SetPassword, Password] =
    Validator.field("newPassword", (b: SetPassword) => b.newPassword, Password.constraint)
}
