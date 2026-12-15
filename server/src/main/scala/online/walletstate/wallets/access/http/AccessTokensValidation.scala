package online.walletstate.wallets.access.http

import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.wallets.access.domain.*
import zio.prelude.Validation

object AccessTokensValidation {

  // The wallet and the scope are typed in the body, so decoding checks them; they pass through to the command.
  private def typed[A]: Constraint[A, A] = new Constraint[A, A] {
    val rules: List[Rule]                     = Nil
    def validate(raw: A): Validation[Rule, A] = Validation.succeed(raw)
  }

  val create: Validator[CreateAccessToken, NewAccessToken] = Validator(
    Validator.field("name", (r: CreateAccessToken) => r.name, AccessTokenName.constraint),
    Validator.field("walletId", (r: CreateAccessToken) => r.walletId, typed),
    Validator.field("scope", (r: CreateAccessToken) => r.scope, typed),
    Validator.field("expiresInDays", (r: CreateAccessToken) => r.expiresInDays, AccessTokenExpiry.constraint)
  )(NewAccessToken.apply)
}
