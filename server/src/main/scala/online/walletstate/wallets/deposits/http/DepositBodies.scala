package online.walletstate.wallets.deposits.http

import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.instruments.http.TaxBody
import zio.schema.{DeriveSchema, Schema}
final case class TermBody(count: Int, unit: String)

object TermBody {
  given Schema[TermBody] = DeriveSchema.gen[TermBody]
}

final case class RateBody(from: String, rate: String)

object RateBody {
  given Schema[RateBody] = DeriveSchema.gen[RateBody]
}

/** The body of `PUT /api/subjects/{subjectId}/deposit`: every field of the terms that a client writes. */
final case class DepositTermsBody(
    asset: AssetId,
    openedOn: String,
    term: Option[TermBody],
    autoRenew: Boolean,
    rates: List[RateBody],
    dayCount: String,
    interestPeriod: String,
    interestTo: String,
    payoutAccount: Option[AccountId],
    incomeAccount: AccountId,
    taxes: List[TaxBody]
)

object DepositTermsBody {
  given Schema[DepositTermsBody] = DeriveSchema.gen[DepositTermsBody]
}

/** The query of `GET /api/subjects/{subjectId}/deposit/schedule`. */
final case class ScheduleQuery(until: Option[String])

object ScheduleQuery {
  given Schema[ScheduleQuery] = DeriveSchema.gen[ScheduleQuery]
}

/** The body of `POST /api/subjects/{subjectId}/deposit/accruals`; absent amounts are the computed ones. */
final case class AccrualBody(to: String, gross: Option[String], taxes: Option[List[String]], description: Option[String])

object AccrualBody {
  given Schema[AccrualBody] = DeriveSchema.gen[AccrualBody]
}
