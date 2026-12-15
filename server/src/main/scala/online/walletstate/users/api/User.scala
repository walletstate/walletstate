package online.walletstate.users.api

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.UserId
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

opaque type Username = String

object Username extends ValueCompanion[String, Username](Constraint.text(
      minLength = 3,
      maxLength = 32,
      pattern = Some("username" -> "^[a-z0-9._-]+$".r),
      normalize = _.trim.toLowerCase
    )) {
  given Example[Username] = Example.of("jdoe")
}

opaque type DisplayName = String

object DisplayName extends ValueCompanion[String, DisplayName](Constraint.text(maxLength = 64)) {
  given Example[DisplayName] = Example.of("Jane Doe")
}

/** A plaintext password, only between the request and the hasher. */
opaque type Password = String

object Password {
  val constraint: Constraint[String, Password] = Constraint.text(minLength = 8, maxLength = 128, normalize = identity)

  /** For sign-in, where any length is checked against the hash. */
  def unchecked(raw: String): Password = raw

  extension (p: Password) def chars: Array[Char] = p.toCharArray
}

enum UserRole {
  case User, Admin
}

object UserRole extends EnumCompanion[UserRole] {
  given Schema[UserRole] = DeriveSchema.gen[UserRole]
}

final case class User(id: UserId, username: Username, displayName: DisplayName, role: UserRole, createdAt: Instant)

object User {
  given Schema[User] = DeriveSchema.gen[User]
}
