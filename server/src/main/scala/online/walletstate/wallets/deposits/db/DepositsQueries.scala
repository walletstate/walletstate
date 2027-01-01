package online.walletstate.wallets.deposits.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill

import online.walletstate.wallets.api.SubjectId
import zio.*

import java.sql.SQLException
import online.walletstate.wallets.api.AccountId

trait DepositsQueries {
  val quill: WalletStateQuill
  import quill.*

  // The row types are not named after their tables, so the table names are given here.
  protected inline def termsRows = quote(querySchema[DepositTermsRow]("deposit_terms"))
  protected inline def taxRows   = quote(querySchema[DepositTaxRow]("deposit_taxes"))

  /** Serializes writes to one subject's terms until the transaction ends; the wallet comes from the transaction's setting. */
  protected def lockDeposit(subject: SubjectId): IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(DepositsQueries.LockKey)},
                                 hashtext(current_setting('app.wallet_id', true) || ':' || ${lift(subject)}::bigint))) AS locked""".as[Query[Int]]
      )
    ).unit

  /** Takes the row lock of the subject's terms for the rest of the transaction; false when there are none. */
  protected def lockTermsRow(subject: SubjectId): IO[SQLException, Boolean] =
    run(quote(sql"SELECT 1 FROM deposit_terms WHERE subject_id = ${lift(subject)}::bigint FOR UPDATE".as[Query[Int]])).map(_.nonEmpty)

  protected def termsRowOf(subject: SubjectId): IO[SQLException, Option[DepositTermsRow]] =
    run(termsRows.filter(_.subjectId == lift(subject))).map(_.headOption)

  protected def allTermsRows: IO[SQLException, List[DepositTermsRow]] = run(termsRows)

  protected def termsAccounts: IO[SQLException, List[AccountId]] = run(termsRows.map(_.accountId))

  protected def ratesOf(subject: SubjectId): IO[SQLException, List[DepositRate]] =
    run(query[DepositRate].filter(_.subjectId == lift(subject)))

  protected def allRates: IO[SQLException, List[DepositRate]] = run(query[DepositRate])

  protected def taxesOf(subject: SubjectId): IO[SQLException, List[DepositTaxRow]] =
    run(taxRows.filter(_.subjectId == lift(subject)))

  protected def allTaxes: IO[SQLException, List[DepositTaxRow]] = run(taxRows)

  protected def accrualsOf(subject: SubjectId): IO[SQLException, List[DepositAccrual]] =
    run(query[DepositAccrual].filter(_.subjectId == lift(subject)))

  protected def allAccruals: IO[SQLException, List[DepositAccrual]] = run(query[DepositAccrual])

  /** The subject whose deposit account is `account`, if any. */
  protected def depositOfAccount(account: AccountId): IO[SQLException, Option[SubjectId]] =
    run(termsRows.filter(_.accountId == lift(account)).map(_.subjectId)).map(_.headOption)

  protected def deleteTerms(subject: SubjectId): IO[SQLException, Unit] = run(termsRows.filter(_.subjectId == lift(subject)).delete).unit

  protected def insertTerms(rows: TermsRows): IO[SQLException, Unit] =
    run(termsRows.insertValue(lift(rows.terms))) *>
      ZIO.when(rows.rates.nonEmpty)(run(liftQuery(rows.rates).foreach(r => query[DepositRate].insertValue(r)))) *>
      ZIO.when(rows.taxes.nonEmpty)(run(liftQuery(rows.taxes).foreach(t => taxRows.insertValue(t)))).unit

  protected def insertAccrual(a: DepositAccrual): IO[SQLException, Unit] = run(query[DepositAccrual].insertValue(lift(a))).unit
}

object DepositsQueries {
  val LockKey: Int = 7350003
}
