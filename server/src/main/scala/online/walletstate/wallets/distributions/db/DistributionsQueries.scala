package online.walletstate.wallets.distributions.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.wallets.api.AssetId
import zio.*

import java.sql.SQLException

trait DistributionsQueries {
  val quill: WalletStateQuill
  import quill.*

  // The row types are not named after their tables, so the table names are given here.
  protected inline def distributionRows = quote(querySchema[DistributionsRow]("distributions"))
  protected inline def paymentRows      = quote(querySchema[DistributionPaymentRow]("distribution_payments"))

  /** Serializes writes to one asset's distributions until the transaction ends. */
  protected def lockDistributions(asset: AssetId): IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(DistributionsQueries.LockKey)}, hashtext(${lift(
            asset
          )}::bigint::text))) AS locked""".as[Query[Int]]
      )
    ).unit

  protected def distributionsRowOf(asset: AssetId): IO[SQLException, Option[DistributionsRow]] =
    run(distributionRows.filter(_.assetId == lift(asset))).map(_.headOption)

  protected def distributionsRowsOf(assets: List[AssetId]): IO[SQLException, List[DistributionsRow]] =
    if (assets.isEmpty) ZIO.succeed(Nil) else run(distributionRows.filter(d => liftQuery(assets).contains(d.assetId)))

  protected def paymentsOfAsset(asset: AssetId): IO[SQLException, List[DistributionPaymentRow]] =
    run(paymentRows.filter(_.assetId == lift(asset)))

  protected def paymentsOfAll(assets: List[AssetId]): IO[SQLException, List[DistributionPaymentRow]] =
    if (assets.isEmpty) ZIO.succeed(Nil) else run(paymentRows.filter(p => liftQuery(assets).contains(p.assetId)))

  protected def deleteDistributions(asset: AssetId): IO[SQLException, Unit] =
    run(distributionRows.filter(_.assetId == lift(asset)).delete).unit

  protected def insertDistributions(row: DistributionsRow, payments: List[DistributionPaymentRow]): IO[SQLException, Unit] =
    run(distributionRows.insertValue(lift(row))) *>
      ZIO.when(payments.nonEmpty)(run(liftQuery(payments).foreach(p => paymentRows.insertValue(p)))).unit
}

object DistributionsQueries {
  val LockKey: Int = 7350007
}
