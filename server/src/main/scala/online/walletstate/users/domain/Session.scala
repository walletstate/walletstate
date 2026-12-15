package online.walletstate.users.domain

import online.walletstate.common.ids.WalletId
import online.walletstate.users.api.{DisplayName, Password, User, Username}
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

final case class Register(username: String, displayName: String, password: String)

object Register {
  given Schema[Register] = DeriveSchema.gen[Register]
}

/** A registration that passed validation. */
final case class NewUser(username: Username, displayName: DisplayName, password: Password)

final case class SignIn(username: String, password: String, rememberMe: Boolean)

object SignIn {
  given Schema[SignIn] = DeriveSchema.gen[SignIn]
}

/** The signed-in user, the wallet the token carries (if any) and when the token expires. */
final case class Session(user: User, walletId: Option[WalletId], expiresAt: Instant)

object Session {
  given Schema[Session] = DeriveSchema.gen[Session]
}

/** What the sign-in and registration screens need before the user submits. */
final case class AuthOptions(registrationEnabled: Boolean, rememberMeDays: Int)

object AuthOptions {
  given Schema[AuthOptions] = DeriveSchema.gen[AuthOptions]
}

final case class UpdateProfile(username: String, displayName: String)

object UpdateProfile {
  given Schema[UpdateProfile] = DeriveSchema.gen[UpdateProfile]
}

/** A profile that passed validation. */
final case class ProfileChange(username: Username, displayName: DisplayName)

final case class ChangePassword(currentPassword: String, newPassword: String)

object ChangePassword {
  given Schema[ChangePassword] = DeriveSchema.gen[ChangePassword]
}

/** A password change that passed validation; the current password is only checked against the hash. */
final case class PasswordChange(current: Password, next: Password)
