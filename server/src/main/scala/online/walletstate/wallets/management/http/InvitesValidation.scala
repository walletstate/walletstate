package online.walletstate.wallets.management.http

import online.walletstate.common.validation.Validator
import online.walletstate.wallets.management.domain.*

object InvitesValidation {

  val join: Validator[JoinWallet, InviteCode] =
    Validator.field("code", (r: JoinWallet) => r.code, InviteCode.constraint)
}
