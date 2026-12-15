package online.walletstate.wallets.holdings.http

import online.walletstate.wallets.api.{AccountId, EntryId}
import online.walletstate.wallets.instruments.http.TaxBody
import zio.schema.{DeriveSchema, Schema}

/** A payout rule of the settings body: the units held on `account` are paid to `payoutAccount`. */
final case class PayoutRuleBody(account: AccountId, payoutAccount: AccountId)

object PayoutRuleBody {
  given Schema[PayoutRuleBody] = DeriveSchema.gen[PayoutRuleBody]
}

/** The body of `PUT /api/subjects/{subjectId}/holding`: every field of the settings that a client writes. */
final case class HoldingSettingsBody(payouts: List[PayoutRuleBody], incomeAccount: AccountId, taxes: List[TaxBody])

object HoldingSettingsBody {
  given Schema[HoldingSettingsBody] = DeriveSchema.gen[HoldingSettingsBody]
}

final case class ReinvestBody(units: String, cost: Option[String], account: AccountId)

object ReinvestBody {
  given Schema[ReinvestBody] = DeriveSchema.gen[ReinvestBody]
}

/** The body of `POST /api/subjects/{subjectId}/holding/payments`; absent amounts are the computed ones. */
final case class PaymentBody(
    date: String,
    `type`: String,
    account: AccountId,
    gross: Option[String],
    taxes: Option[List[String]],
    reinvest: Option[ReinvestBody],
    description: Option[String]
)

object PaymentBody {
  given Schema[PaymentBody] = DeriveSchema.gen[PaymentBody]
}

/** The body of `POST /api/subjects/{subjectId}/holding/payments/link`; absent amounts are derived from the entry's inflow. */
final case class LinkBody(
    date: String,
    `type`: String,
    account: AccountId,
    entry: EntryId,
    version: Int,
    gross: Option[String],
    taxes: Option[List[String]],
    description: Option[String]
)

object LinkBody {
  given Schema[LinkBody] = DeriveSchema.gen[LinkBody]
}

/** The body of the skip and reopen routes: the part of a payment. */
final case class PartKeyBody(date: String, `type`: String, account: AccountId)

object PartKeyBody {
  given Schema[PartKeyBody] = DeriveSchema.gen[PartKeyBody]
}

/** The query of `GET /api/subjects/{subjectId}/holding/payments/candidates`. */
final case class CandidatesQuery(date: String, `type`: String, account: String, q: Option[String])

object CandidatesQuery {
  given Schema[CandidatesQuery] = DeriveSchema.gen[CandidatesQuery]
}

/** A valid candidates request. */
final case class CandidatesFilter(key: online.walletstate.wallets.holdings.domain.PartKey, search: Option[String])
