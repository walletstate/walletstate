package online.walletstate.wallets.holdings.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill

import online.walletstate.wallets.api.{AccountId, AssetId, EntryId}
import online.walletstate.wallets.holdings.domain.PaymentType
import online.walletstate.wallets.subjects.domain.SubjectId
import zio.*

import java.sql.SQLException
import java.time.LocalDate
trait HoldingsQueries {
  val quill: WalletStateQuill
  import quill.*

  // The row types are not named after their tables, so the table names are given here.
  protected inline def settingsRows = quote(querySchema[HoldingSettingsRow]("holding_settings"))
  protected inline def taxRows      = quote(querySchema[HoldingTaxRow]("holding_taxes"))
  protected inline def payoutRows   = quote(querySchema[HoldingPayoutRow]("holding_payouts"))
  protected inline def paymentRows  = quote(querySchema[HoldingPaymentRow]("holding_payments"))

  /** Serializes writes to one subject's holding until the transaction ends; the wallet comes from the transaction's setting. */
  protected def lockHolding(subject: SubjectId): IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(HoldingsQueries.LockKey)},
                                 hashtext(current_setting('app.wallet_id', true) || ':' || ${lift(subject)}::bigint))) AS locked""".as[Query[Int]]
      )
    ).unit

  /** Takes the row lock of the subject's settings for the rest of the transaction; false when there are none. */
  protected def lockSettingsRow(subject: SubjectId): IO[SQLException, Boolean] =
    run(quote(sql"SELECT 1 FROM holding_settings WHERE subject_id = ${lift(subject)}::bigint FOR UPDATE".as[Query[Int]])).map(_.nonEmpty)

  protected def settingsRowOf(subject: SubjectId): IO[SQLException, Option[HoldingSettingsRow]] =
    run(settingsRows.filter(_.subjectId == lift(subject))).map(_.headOption)

  protected def allSettingsRows: IO[SQLException, List[HoldingSettingsRow]] = run(settingsRows)

  protected def taxesOf(subject: SubjectId): IO[SQLException, List[HoldingTaxRow]] =
    run(taxRows.filter(_.subjectId == lift(subject)))

  protected def allTaxes: IO[SQLException, List[HoldingTaxRow]] = run(taxRows)

  protected def payoutsOf(subject: SubjectId): IO[SQLException, List[HoldingPayoutRow]] =
    run(payoutRows.filter(_.subjectId == lift(subject)))

  protected def allPayouts: IO[SQLException, List[HoldingPayoutRow]] = run(payoutRows)

  /** The closed parts of the subject's payments. */
  protected def partsOf(subject: SubjectId): IO[SQLException, List[HoldingPaymentRow]] =
    run(paymentRows.filter(_.subjectId == lift(subject)))

  protected def allParts: IO[SQLException, List[HoldingPaymentRow]] = run(paymentRows)

  /** The part that the entry closes, if any. */
  protected def partOfEntry(entry: EntryId): IO[SQLException, Option[HoldingPaymentRow]] =
    run(paymentRows.filter(_.entryId.exists(_ == lift(entry)))).map(_.headOption)

  /** The subject whose settings are for `asset`, if any. */
  protected def holdingOfAsset(asset: AssetId): IO[SQLException, Option[SubjectId]] =
    run(settingsRows.filter(_.assetId == lift(asset)).map(_.subjectId)).map(_.headOption)

  protected def deleteSettings(subject: SubjectId): IO[SQLException, Unit] = run(settingsRows.filter(_.subjectId == lift(subject)).delete).unit

  protected def insertSettings(rows: SettingsRows): IO[SQLException, Unit] =
    run(settingsRows.insertValue(lift(rows.settings))) *>
      ZIO.when(rows.taxes.nonEmpty)(run(liftQuery(rows.taxes).foreach(t => taxRows.insertValue(t)))).unit *>
      ZIO.when(rows.payouts.nonEmpty)(run(liftQuery(rows.payouts).foreach(r => payoutRows.insertValue(r)))).unit

  protected def insertPart(p: HoldingPaymentRow): IO[SQLException, Unit] = run(paymentRows.insertValue(lift(p))).unit

  protected def deletePart(subject: SubjectId, date: LocalDate, tpe: PaymentType, account: AccountId): IO[SQLException, Unit] =
    run(
      paymentRows.filter(r => r.subjectId == lift(subject) && r.payDate == lift(date) && r.`type` == lift(tpe) && r.accountId == lift(account)).delete
    ).unit
}

object HoldingsQueries {
  val LockKey: Int = 7350005
}
