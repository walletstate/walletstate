package online.walletstate.wallets.instruments.http

import zio.schema.{DeriveSchema, Schema}
import online.walletstate.wallets.api.AccountId

final case class TaxBody(name: String, rate: String, account: AccountId)

object TaxBody {
  given Schema[TaxBody] = DeriveSchema.gen[TaxBody]
}
