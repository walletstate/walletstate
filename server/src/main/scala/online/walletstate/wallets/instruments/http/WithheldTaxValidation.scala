package online.walletstate.wallets.instruments.http

import online.walletstate.common.validation.{Constraint, Validator}

import online.walletstate.wallets.instruments.domain.*
import zio.prelude.Validation
import online.walletstate.wallets.api.AccountId

object WithheldTaxValidation {

  private val tax: Validator[TaxBody, WithheldTax] =
    Validator(
      Validator.field("name", (t: TaxBody) => t.name, TaxName.constraint),
      Validator.field("rate", (t: TaxBody) => t.rate, TaxRate.constraint),
      Validator[TaxBody, AccountId](Nil, t => Validation.succeed(t.account))
    )(WithheldTax.apply)

  /** The taxes list of a body: at most `WithheldTax.Max`, each valid, names unique case-insensitively. */
  def list[In](name: String, get: In => List[TaxBody]): Validator[In, List[WithheldTax]] =
    Validator(
      Validator.field(name, get, Constraint.size[TaxBody](maxLength = WithheldTax.Max)),
      Validator.each(name, get, tax),
      Validator.unique(name, get, (t: TaxBody) => t.name.trim.toLowerCase, ".name")
    )((_, ts, _) => ts)
}
