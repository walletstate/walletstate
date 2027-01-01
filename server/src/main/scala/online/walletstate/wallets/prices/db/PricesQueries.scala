package online.walletstate.wallets.prices.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.paging.{Direction, PageRequest}
import online.walletstate.common.values.Zone
import online.walletstate.wallets.api.*
import online.walletstate.wallets.prices.domain.Quote
import zio.*

import java.sql.SQLException
import java.time.Instant

/** One line of the price list, stored or derived: `ref` is the price id, or the entry id of a derived price. */
final case class PriceRecord(at: Instant, sourceRank: Int, ref: Long, baseId: AssetId, quoteId: AssetId, value: PriceValue) {
  def key: PriceKey = PriceKey(at, sourceRank, ref)
}

/** The stored prices of an asset against `other`, of one owner: the first and the newest instant so far. */
final case class StoredPair(other: AssetId, market: Boolean, firstAt: Option[Instant], newestAt: Option[Instant])

/** The latest stored price of a pair and owner, as the conversion reads it. */
final case class StoredQuote(baseId: AssetId, quoteId: AssetId, at: Instant, market: Boolean, value: PriceValue) {
  def quote: Quote = Quote(baseId, quoteId, at, if (market) PriceSource.Market else PriceSource.Manual, value.value)
}

trait PricesQueries {
  val quill: WalletStateQuill
  import quill.*

  protected def insertPrice(p: Price): IO[SQLException, Unit] = run(query[Price].insertValue(lift(p))).unit

  /** The price with this id when the transaction sees it: a wallet's own or a market price. */
  protected def priceById(id: PriceId): IO[SQLException, Option[Price]] =
    run(query[Price].filter(_.id == lift(id))).map(_.headOption)

  protected def marketPriceAt(base: AssetId, quote: AssetId, at: Instant): IO[SQLException, Option[Price]] =
    run(query[Price].filter(p => p.walletId.isEmpty && p.baseId == lift(base) && p.quoteId == lift(quote) && p.at == lift(at))).map(_.headOption)

  protected def updatePrice(p: Price): IO[SQLException, Unit] =
    run(
      query[Price]
        .filter(_.id == lift(p.id))
        .update(_.baseId -> lift(p.baseId), _.quoteId -> lift(p.quoteId), _.at -> lift(p.at), _.value -> lift(p.value))
    ).unit

  protected def deletePrice(id: PriceId): IO[SQLException, Unit] = run(query[Price].filter(_.id == lift(id)).delete).unit

  /** Serializes market price writes, so a batch upsert and another write cannot race on the same key. */
  protected def lockMarketPrices: IO[SQLException, Unit] =
    run(quote(sql"SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(PricesQueries.MarketLockKey)})) AS locked".as[Query[Int]])).unit

  /** Up to `limit + 1` stored prices of the asset past the cursor in its direction, newest first for `Forward`. */
  protected def storedRecords(
      asset: AssetId,
      counter: Option[AssetId],
      market: Boolean,
      manual: Boolean,
      page: PageRequest[PriceKey]
  ): IO[SQLException, List[PriceRecord]] = {
    val fetch      = page.limit + 1
    val key        = page.cursor.map(_.key)
    val hasKey     = key.isDefined
    val at         = key.fold(Instant.EPOCH)(_.at)
    val rank       = key.fold(0)(_.sourceRank)
    val ref        = PriceId.fromLong(key.fold(0L)(_.ref))
    val hasCounter = counter.isDefined
    val other      = counter.getOrElse(asset)
    val marketRank = PriceKey.rankOf(PriceSource.Market)
    val manualRank = PriceKey.rankOf(PriceSource.Manual)

    inline def ranked = quote(
      query[Price]
        .filter(p =>
          ((p.baseId == lift(asset) && (!lift(hasCounter) || p.quoteId == lift(other))) ||
            (p.quoteId == lift(asset) && (!lift(hasCounter) || p.baseId == lift(other)))) &&
            ((lift(market) && p.walletId.isEmpty) || (lift(manual) && p.walletId.isDefined))
        )
        .map(p => (p.at, if (p.walletId.isEmpty) lift(marketRank) else lift(manualRank), p.id, p.baseId, p.quoteId, p.value))
    )

    val rows =
      if (page.cursor.exists(_.direction == Direction.Backward))
        run(
          quote(
            ranked
              .filter(r => after(r._1, r._2, r._3)(lift(at), lift(rank), lift(ref)))
              .sortBy(r => (r._1, r._2, r._3))(using Ord(Ord.asc, Ord.asc, Ord.asc))
              .take(lift(fetch))
          )
        )
      else
        run(
          quote(
            ranked
              .filter(r => !lift(hasKey) || before(r._1, r._2, r._3)(lift(at), lift(rank), lift(ref)))
              .sortBy(r => (r._1, r._2, r._3))(using Ord(Ord.desc, Ord.desc, Ord.desc))
              .take(lift(fetch))
          )
        )
    rows.map(_.map((at, rank, id, base, quote, value) => PriceRecord(at, rank, id.toLong, base, quote, value)))
  }

  /** Up to `limit + 1` market prices matching the filter past the cursor, newest first for `Forward`. */
  protected def marketRecords(filter: MarketPriceFilter): IO[SQLException, List[PriceRecord]] = {
    val page       = filter.page
    val fetch      = page.limit + 1
    val key        = page.cursor.map(_.key)
    val hasKey     = key.isDefined
    val at         = key.fold(Instant.EPOCH)(_.at)
    val ref        = PriceId.fromLong(key.fold(0L)(_.ref))
    val hasAsset   = filter.asset.isDefined
    val asset      = filter.asset.getOrElse(AssetId.fromLong(0L))
    val hasCounter = filter.counter.isDefined
    val other      = filter.counter.getOrElse(asset)
    val hasBases   = filter.bases.nonEmpty
    val bases      = filter.bases.map(_.toLong)
    val hasQuotes  = filter.quotes.nonEmpty
    val quotes     = filter.quotes.map(_.toLong)
    val hasFrom    = filter.from.isDefined
    val from       = filter.from.getOrElse(Instant.EPOCH)
    val hasTo      = filter.to.isDefined
    val to         = filter.to.getOrElse(Instant.EPOCH)
    val rank       = PriceKey.rankOf(PriceSource.Market)

    inline def matching = quote(
      query[Price]
        .filter(p =>
          p.walletId.isEmpty &&
            (!lift(hasAsset) || (p.baseId == lift(asset) && (!lift(hasCounter) || p.quoteId == lift(other))) ||
              (p.quoteId == lift(asset) && (!lift(hasCounter) || p.baseId == lift(other)))) &&
            (!lift(hasBases) || p.baseId.anyOf(lift(bases))) &&
            (!lift(hasQuotes) || p.quoteId.anyOf(lift(quotes))) &&
            (!lift(hasFrom) || p.at.atLeast(lift(from))) &&
            (!lift(hasTo) || p.at.below(lift(to)))
        )
        .map(p => (p.at, p.id, p.baseId, p.quoteId, p.value))
    )

    val rows =
      if (page.cursor.exists(_.direction == Direction.Backward))
        run(
          quote(
            matching
              .filter(r => after(r._1, r._2)(lift(at), lift(ref)))
              .sortBy(r => (r._1, r._2))(using Ord(Ord.asc, Ord.asc))
              .take(lift(fetch))
          )
        )
      else
        run(
          quote(
            matching
              .filter(r => !lift(hasKey) || before(r._1, r._2)(lift(at), lift(ref)))
              .sortBy(r => (r._1, r._2))(using Ord(Ord.desc, Ord.desc))
              .take(lift(fetch))
          )
        )
    rows.map(_.map((at, id, base, quote, value) => PriceRecord(at, rank, id.toLong, base, quote, value)))
  }

  /** For each asset that `asset` has a stored price against and each owner, the first and newest instants at or before `until`, if any. */
  protected def storedPairs(asset: AssetId, until: Instant): IO[SQLException, List[StoredPair]] =
    run(
      quote(
        sql"""SELECT t.other, t.market,
                     min(t."at") FILTER (WHERE t."at" <= ${lift(until)}::timestamptz) AS first_at,
                     max(t."at") FILTER (WHERE t."at" <= ${lift(until)}::timestamptz) AS newest_at
              FROM (
                SELECT p.quote_id AS other, p.wallet_id IS NULL AS market, p."at"
                FROM prices p WHERE p.base_id = ${lift(asset)}
                UNION ALL
                SELECT p.base_id AS other, p.wallet_id IS NULL AS market, p."at"
                FROM prices p WHERE p.quote_id = ${lift(asset)}
              ) t
              GROUP BY t.other, t.market""".as[Query[StoredPair]]
      )
    )

  /** For each directed pair and owner (market or the wallet's own), the latest stored price at or before `at`. */
  protected def latestStored(at: Instant, pairs: List[(AssetId, AssetId)]): IO[SQLException, List[StoredQuote]] =
    if (pairs.isEmpty) ZIO.succeed(Nil)
    else {
      val bases  = pairs.map(_._1.toLong)
      val quotes = pairs.map(_._2.toLong)
      run(
        quote(
          sql"""SELECT k.base_id, k.quote_id, l."at" AS at, o.market AS market, l."value" AS value
                FROM unnest(${lift(bases)}::bigint[], ${lift(quotes)}::bigint[])
                     AS k(base_id, quote_id)
                CROSS JOIN (VALUES (true), (false)) AS o(market)
                CROSS JOIN LATERAL (
                  SELECT p."at", p."value"
                  FROM prices p
                  WHERE p.base_id = k.base_id AND p.quote_id = k.quote_id AND p."at" <= ${lift(at)}::timestamptz
                    AND (p.wallet_id IS NULL) = o.market
                  ORDER BY p."at" DESC
                  LIMIT 1
                ) l""".as[Query[StoredQuote]]
        )
      )
    }

  /** For each directed pair and owner, the latest stored price of every local day (in `zone`) among those after `from` and at or before `until`. */
  protected def storedInSpan(from: Instant, until: Instant, zone: Zone, pairs: List[(AssetId, AssetId)]): IO[SQLException, List[StoredQuote]] =
    if (pairs.isEmpty) ZIO.succeed(Nil)
    else {
      val bases  = pairs.map(_._1.toLong)
      val quotes = pairs.map(_._2.toLong)
      run(
        quote(
          sql"""SELECT DISTINCT ON (t.base_id, t.quote_id, t.market, t.day) t.base_id, t.quote_id, t."at" AS at, t.market, t."value" AS value
                FROM (
                  SELECT p.base_id, p.quote_id, p."at", p.wallet_id IS NULL AS market, p."value",
                         (p."at" AT TIME ZONE ${lift(zone.value)}::text)::date AS day
                  FROM prices p
                  JOIN unnest(${lift(bases)}::bigint[], ${lift(quotes)}::bigint[]) AS k(base_id, quote_id)
                    ON k.base_id = p.base_id AND k.quote_id = p.quote_id
                  WHERE p."at" > ${lift(from)}::timestamptz AND p."at" <= ${lift(until)}::timestamptz
                ) t
                ORDER BY t.base_id, t.quote_id, t.market, t.day, t."at" DESC""".as[Query[StoredQuote]]
        )
      )
    }
}

object PricesQueries {
  val MarketLockKey: Long = 7350003L
}
