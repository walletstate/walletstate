package online.walletstate.wallets.bonds.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.api.AssetId
import zio.*

import java.sql.SQLException

trait BondsQueries {
  val quill: WalletStateQuill
  import quill.*

  // The row types are not named after their tables, so the table names are given here.
  protected inline def termRows   = quote(querySchema[BondTermsRow]("bond_terms"))
  protected inline def couponRows = quote(querySchema[BondCouponRow]("bond_coupons"))

  /** Serializes writes to one bond's terms until the transaction ends. */
  protected def lockBond(asset: AssetId): IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(BondsQueries.LockKey)}, hashtext(${lift(
            asset
          )}::bigint::text))) AS locked""".as[Query[Int]]
      )
    ).unit

  protected def termsRowOf(asset: AssetId): IO[SQLException, Option[BondTermsRow]] =
    run(termRows.filter(_.assetId == lift(asset))).map(_.headOption)

  protected def termsRowsOf(assets: List[AssetId]): IO[SQLException, List[BondTermsRow]] =
    if (assets.isEmpty) ZIO.succeed(Nil) else run(termRows.filter(t => liftQuery(assets).contains(t.assetId)))

  protected def couponsOf(asset: AssetId): IO[SQLException, List[BondCouponRow]] =
    run(couponRows.filter(_.assetId == lift(asset)))

  protected def couponsOfAll(assets: List[AssetId]): IO[SQLException, List[BondCouponRow]] =
    if (assets.isEmpty) ZIO.succeed(Nil) else run(couponRows.filter(c => liftQuery(assets).contains(c.assetId)))

  protected def deleteTerms(asset: AssetId): IO[SQLException, Unit] = run(termRows.filter(_.assetId == lift(asset)).delete).unit

  protected def insertTerms(terms: BondTermsRow, coupons: List[BondCouponRow]): IO[SQLException, Unit] =
    run(termRows.insertValue(lift(terms))) *>
      ZIO.when(coupons.nonEmpty)(run(liftQuery(coupons).foreach(c => couponRows.insertValue(c)))).unit
}

object BondsQueries {
  val LockKey: Int = 7350006
}
