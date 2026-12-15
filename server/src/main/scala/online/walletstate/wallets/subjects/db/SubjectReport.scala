package online.walletstate.wallets.subjects.db

import online.walletstate.common.values.EnumCompanion

import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.entries.domain.Total
import zio.schema.{DeriveSchema, Schema}

import java.time.LocalDate

/** The report is a read model: it reads the entries' postings, so its types live beside the query rather than in the subject domain. */
enum ReportPeriod {
  case Month, Year

  /** The unit `date_trunc` takes. */
  def unit: String = this match {
    case Month => "month"
    case Year  => "year"
  }
}

object ReportPeriod extends EnumCompanion[ReportPeriod]

/** A valid report request: `from` and `to` are local dates in the wallet's zone, both inclusive. */
final case class ReportFilter(period: ReportPeriod, from: Option[LocalDate], to: Option[LocalDate])

/** The sum of a subject's postings on an account in an asset in the period that starts on `period`. */
final case class ReportRow(period: LocalDate, account: AccountId, asset: AssetId, amount: Total)

object ReportRow {
  given Schema[ReportRow] = DeriveSchema.gen[ReportRow]
}

final case class SubjectReport(rows: List[ReportRow])

object SubjectReport {
  given Schema[SubjectReport] = DeriveSchema.gen[SubjectReport]
}
