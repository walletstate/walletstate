package online.walletstate.wallets.prices.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.paging.{Direction, PageRequest}
import online.walletstate.common.values.Zone

import online.walletstate.wallets.api.*
import online.walletstate.wallets.prices.domain.Quote
import zio.*

import java.math.MathContext
import java.sql.SQLException
import java.time.Instant

/** The rate of an exchange entry: what was given (`baseAmount`, positive) and what was got (`quoteAmount`, negative) on `Conversion`. */
final case class DerivedRow(entryId: EntryId, at: Instant, baseId: AssetId, quoteId: AssetId, baseAmount: BigDecimal, quoteAmount: BigDecimal) {
  def value: PriceValue = PriceValue.unchecked(BigDecimal(quoteAmount.abs.bigDecimal.divide(baseAmount.bigDecimal, MathContext.DECIMAL128)))

  def quote: Quote = Quote(baseId, quoteId, at, PriceSource.Derived, value.value)

  def record: PriceRecord = PriceRecord(at, PriceKey.rankOf(PriceSource.Derived), entryId.toLong, baseId, quoteId, value)
}

/** The derived prices of an asset against `other`: the first and the newest instant so far. */
final case class DerivedPair(other: AssetId, firstAt: Option[Instant], newestAt: Option[Instant])

/**
 * Derived prices: the entries whose `Conversion` postings are in exactly two assets, one given and one got. A leg that nets to zero does not count as
 * involved.
 */
trait DerivedPricesQueries {
  val quill: WalletStateQuill
  import quill.*

  private val Rank = PriceKey.rankOf(PriceSource.Derived)

  /** Up to `limit + 1` derived prices of the asset past the cursor in its direction, newest first for `Forward`. */
  protected def derivedRecords(
      conversion: AccountId,
      asset: AssetId,
      counter: Option[AssetId],
      page: PageRequest[PriceKey]
  ): IO[SQLException, List[PriceRecord]] = {
    val fetch = page.limit + 1
    val key   = page.cursor.map(_.key)
    val at    = key.map(_.at)
    val rank  = key.map(_.sourceRank)
    val ref   = key.map(_.ref)
    val kind  = Rank
    if (page.cursor.exists(_.direction == Direction.Backward))
      run(
        quote(
          sql"""WITH grouped AS (
                  SELECT p.entry_id, p.datetime, p.asset_id, sum(p.amount) AS amount
                  FROM postings p WHERE p.account_id = ${lift(conversion)}::bigint
                  GROUP BY p.entry_id, p.datetime, p.asset_id HAVING sum(p.amount) <> 0
                ), legs AS (
                  SELECT g.*, count(*) OVER (PARTITION BY g.entry_id) AS leg_count FROM grouped g
                )
                SELECT b.entry_id, b.datetime AS at, b.asset_id AS base_id, q.asset_id AS quote_id, b.amount AS base_amount, q.amount AS quote_amount
                FROM legs b JOIN legs q ON q.entry_id = b.entry_id AND b.amount > 0 AND q.amount < 0 AND b.leg_count = 2
                WHERE ((b.asset_id = ${lift(asset)}::bigint AND (${lift(counter)}::bigint IS NULL OR q.asset_id = ${lift(counter)}::bigint))
                    OR (q.asset_id = ${lift(asset)}::bigint AND (${lift(counter)}::bigint IS NULL OR b.asset_id = ${lift(counter)}::bigint)))
                  AND (b.datetime, ${lift(kind)}::int, b.entry_id) > (${lift(at)}::timestamptz, ${lift(rank)}::int, ${lift(ref)}::bigint)
                ORDER BY b.datetime, b.entry_id
                LIMIT ${lift(fetch)}""".as[Query[DerivedRow]]
        )
      ).map(_.map(_.record))
    else
      run(
        quote(
          sql"""WITH grouped AS (
                  SELECT p.entry_id, p.datetime, p.asset_id, sum(p.amount) AS amount
                  FROM postings p WHERE p.account_id = ${lift(conversion)}::bigint
                  GROUP BY p.entry_id, p.datetime, p.asset_id HAVING sum(p.amount) <> 0
                ), legs AS (
                  SELECT g.*, count(*) OVER (PARTITION BY g.entry_id) AS leg_count FROM grouped g
                )
                SELECT b.entry_id, b.datetime AS at, b.asset_id AS base_id, q.asset_id AS quote_id, b.amount AS base_amount, q.amount AS quote_amount
                FROM legs b JOIN legs q ON q.entry_id = b.entry_id AND b.amount > 0 AND q.amount < 0 AND b.leg_count = 2
                WHERE ((b.asset_id = ${lift(asset)}::bigint AND (${lift(counter)}::bigint IS NULL OR q.asset_id = ${lift(counter)}::bigint))
                    OR (q.asset_id = ${lift(asset)}::bigint AND (${lift(counter)}::bigint IS NULL OR b.asset_id = ${lift(counter)}::bigint)))
                  AND (${lift(at)}::timestamptz IS NULL
                    OR (b.datetime, ${lift(kind)}::int, b.entry_id) < (${lift(at)}::timestamptz, ${lift(rank)}::int, ${lift(ref)}::bigint))
                ORDER BY b.datetime DESC, b.entry_id DESC
                LIMIT ${lift(fetch)}""".as[Query[DerivedRow]]
        )
      ).map(_.map(_.record))
  }

  /** For each asset that `asset` has a derived price against, the first and newest instants at or before `until`, if any. */
  protected def derivedPairs(conversion: AccountId, asset: AssetId, until: Instant): IO[SQLException, List[DerivedPair]] =
    run(
      quote(
        sql"""WITH grouped AS (
                SELECT p.entry_id, p.datetime, p.asset_id, sum(p.amount) AS amount
                FROM postings p WHERE p.account_id = ${lift(conversion)}::bigint
                GROUP BY p.entry_id, p.datetime, p.asset_id HAVING sum(p.amount) <> 0
              ), legs AS (
                SELECT g.*, count(*) OVER (PARTITION BY g.entry_id) AS leg_count FROM grouped g
              )
              SELECT o.asset_id AS other,
                     min(o.datetime) FILTER (WHERE o.datetime <= ${lift(until)}::timestamptz) AS first_at,
                     max(o.datetime) FILTER (WHERE o.datetime <= ${lift(until)}::timestamptz) AS newest_at
              FROM legs a JOIN legs o ON o.entry_id = a.entry_id AND o.asset_id <> a.asset_id AND sign(o.amount) <> sign(a.amount)
              WHERE a.asset_id = ${lift(asset)}::bigint AND a.leg_count = 2
              GROUP BY o.asset_id""".as[Query[DerivedPair]]
      )
    )

  /** For each directed pair, the latest derived price at or before `at`. */
  protected def latestDerived(conversion: AccountId, at: Instant, pairs: List[(AssetId, AssetId)]): IO[SQLException, List[DerivedRow]] =
    if (pairs.isEmpty) ZIO.succeed(Nil)
    else {
      val bases  = pairs.map(_._1.toLong)
      val quotes = pairs.map(_._2.toLong)
      run(
        quote(
          sql"""WITH grouped AS (
                  SELECT p.entry_id, p.datetime, p.asset_id, sum(p.amount) AS amount
                  FROM postings p WHERE p.account_id = ${lift(conversion)}::bigint AND p.datetime <= ${lift(at)}::timestamptz
                  GROUP BY p.entry_id, p.datetime, p.asset_id HAVING sum(p.amount) <> 0
                ), legs AS (
                  SELECT g.*, count(*) OVER (PARTITION BY g.entry_id) AS leg_count FROM grouped g
                )
                SELECT DISTINCT ON (b.asset_id, q.asset_id)
                       b.entry_id, b.datetime AS at, b.asset_id AS base_id, q.asset_id AS quote_id, b.amount AS base_amount, q.amount AS quote_amount
                FROM legs b JOIN legs q ON q.entry_id = b.entry_id AND b.amount > 0 AND q.amount < 0 AND b.leg_count = 2
                JOIN unnest(${lift(bases)}::bigint[], ${lift(quotes)}::bigint[])
                     AS k(base_id, quote_id) ON k.base_id = b.asset_id AND k.quote_id = q.asset_id
                ORDER BY b.asset_id, q.asset_id, b.datetime DESC, b.entry_id DESC""".as[Query[DerivedRow]]
        )
      )
    }

  /** For each directed pair, the latest derived price of every local day (in `zone`) among those after `from` and at or before `until`. */
  protected def derivedInSpan(
      conversion: AccountId,
      from: Instant,
      until: Instant,
      zone: Zone,
      pairs: List[(AssetId, AssetId)]
  ): IO[SQLException, List[DerivedRow]] =
    if (pairs.isEmpty) ZIO.succeed(Nil)
    else {
      val bases  = pairs.map(_._1.toLong)
      val quotes = pairs.map(_._2.toLong)
      run(
        quote(
          sql"""WITH grouped AS (
                  SELECT p.entry_id, p.datetime, p.asset_id, sum(p.amount) AS amount
                  FROM postings p
                  WHERE p.account_id = ${lift(conversion)}::bigint
                    AND p.datetime > ${lift(from)}::timestamptz AND p.datetime <= ${lift(until)}::timestamptz
                  GROUP BY p.entry_id, p.datetime, p.asset_id HAVING sum(p.amount) <> 0
                ), legs AS (
                  SELECT g.*, count(*) OVER (PARTITION BY g.entry_id) AS leg_count FROM grouped g
                ), found AS (
                  SELECT b.entry_id, b.datetime AS at, b.asset_id AS base_id, q.asset_id AS quote_id, b.amount AS base_amount, q.amount AS quote_amount,
                         (b.datetime AT TIME ZONE ${lift(zone.value)}::text)::date AS day
                  FROM legs b JOIN legs q ON q.entry_id = b.entry_id AND b.amount > 0 AND q.amount < 0 AND b.leg_count = 2
                  JOIN unnest(${lift(bases)}::bigint[], ${lift(quotes)}::bigint[])
                       AS k(base_id, quote_id) ON k.base_id = b.asset_id AND k.quote_id = q.asset_id
                )
                SELECT DISTINCT ON (base_id, quote_id, day) entry_id, at, base_id, quote_id, base_amount, quote_amount
                FROM found
                ORDER BY base_id, quote_id, day, at DESC, entry_id DESC""".as[Query[DerivedRow]]
        )
      )
    }
}
