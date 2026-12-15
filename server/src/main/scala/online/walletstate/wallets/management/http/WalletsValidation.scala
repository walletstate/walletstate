package online.walletstate.wallets.management.http

import online.walletstate.common.validation.Validator
import online.walletstate.common.values.Zone
import online.walletstate.wallets.management.domain.*
import zio.prelude.Validation

object WalletsValidation {

  val create: Validator[CreateWallet, NewWallet] =
    Validator(
      Validator.field("name", (r: CreateWallet) => r.name, WalletName.constraint),
      Validator.field("zone", (r: CreateWallet) => r.zone, Zone.constraint)
    )(NewWallet.apply)

  val update: Validator[UpdateWallet, WalletUpdate] =
    Validator(
      Validator.field("name", (r: UpdateWallet) => r.name, WalletName.constraint),
      Validator.field("zone", (r: UpdateWallet) => r.zone, Zone.constraint),
      Validator(Nil, (r: UpdateWallet) => Validation.succeed(r.displayAsset))
    )(WalletUpdate.apply)
}
