package online.walletstate.wallets.access.http

import online.walletstate.common.validation.Validator
import online.walletstate.wallets.access.domain.*

object AccessTokensValidation {

  val create: Validator[CreateAccessToken, NewAccessToken] = Validator(
    Validator.field("name", (r: CreateAccessToken) => r.name, AccessTokenName.constraint),
    Validator.pass((r: CreateAccessToken) => r.target),
    Validator.pass((r: CreateAccessToken) => r.scope),
    Validator.field("expiresInDays", (r: CreateAccessToken) => r.expiresInDays, AccessTokenExpiry.constraint)
  )(NewAccessToken.apply)
}
