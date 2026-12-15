package online.walletstate.wallets.api

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.IdCompanion
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import zio.schema.{DeriveSchema, Schema}

opaque type AccountId = Long
object AccountId extends IdCompanion[AccountId]

enum AccountType {
  case Asset, Liability, Equity, Income, Expense
}

object AccountType extends EnumCompanion[AccountType] {
  given Schema[AccountType]  = DeriveSchema.gen[AccountType]
  given Example[AccountType] = Example.of(AccountType.Expense)
}

enum AccountRole {
  case Conversion, Opening, Unsorted
}

object AccountRole extends EnumCompanion[AccountRole] {
  given Schema[AccountRole] = DeriveSchema.gen[AccountRole]
}

opaque type AccountName = String

object AccountName extends ValueCompanion[String, AccountName](Constraint.text(maxLength = 64)) {
  given Example[AccountName] = Example.of("Mono Black")
}
