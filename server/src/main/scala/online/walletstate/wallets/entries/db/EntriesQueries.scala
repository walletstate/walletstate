package online.walletstate.wallets.entries.db

import online.walletstate.wallets.api.{AccountId, Amount, AssetId, EntryId}
import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.paging.{Cursor, Direction, PageRequest}
import online.walletstate.common.values.{Tags, Zone}

import online.walletstate.wallets.entries.domain.*
import zio.*

import java.sql.SQLException
import java.time.Instant
trait EntriesQueries {
  val quill: WalletStateQuill
  import quill.*

  given MappedEncoding[EntrySnapshot, JsonbValue[EntrySnapshot]] = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[EntrySnapshot], EntrySnapshot] = MappedEncoding(_.value)

  // The row types are not named after their tables, so the table names are given here.
  protected inline def entryRows   = quote(querySchema[EntryRow]("entries"))
  protected inline def postingRows = quote(querySchema[PostingRow]("postings"))
  protected inline def versionRows = quote(querySchema[EntryVersionRow]("entry_versions"))

  // Only the type of an account is needed to tell categories from the other accounts; the accounts area owns the table.
  private inline def accountTypeRows = quote(querySchema[AccountTypeRef]("accounts"))

  // A posting of the entry `e`; the dimensions of the filter that are not set are always met, a set one with no values is never met.
  private inline def postingsOf(inline e: EntryRow) = postingRows.filter(p => p.walletId == e.walletId && p.entryId == e.id)

  private inline def tagsMatch(inline tags: Tags, inline f: LedgerFilterSql) = tags.hasAnyKey(lift(f.tagKeys)) || tags.containsAny(lift(f.tagPairs))

  // The posting's own asset and amount against the filter's assets and amount range.
  private inline def postingMatches(inline asset: AssetId, inline amount: Amount, inline f: LedgerFilterSql) =
    (!lift(f.hasAssets) || asset.anyOf(lift(f.assets))) &&
      (!lift(f.hasMin) || amount.absolute.atLeast(lift(f.amountMin))) &&
      (!lift(f.hasMax) || amount.absolute.atMost(lift(f.amountMax)))

  // Whether the entry `e` meets every dimension the filter sets; a posting dimension is met by some posting, not necessarily the same one for
  // different dimensions, tags by the entry or any posting.
  private inline def entryMatches(inline e: EntryRow, inline f: LedgerFilterSql): Boolean =
    (!lift(f.hasSearch) || e.description.ilike(lift(f.search))) &&
      (!lift(f.hasFrom) || e.datetime.atLeast(lift(f.from))) &&
      (!lift(f.hasUntil) || e.datetime.below(lift(f.until))) &&
      (!lift(f.hasKinds) || (lift(f.withOtherKind) && e.kind.isEmpty) || e.kind.anyOfText(lift(f.kinds))) &&
      (!lift(f.hasAccounts) || postingsOf(e).filter(p => p.accountId.anyOf(lift(f.accounts))).nonEmpty) &&
      (!lift(f.hasCategories) || postingsOf(e).filter(p => p.accountId.anyOf(lift(f.categories))).nonEmpty) &&
      (!lift(f.hasAssets) || postingsOf(e).filter(p => p.assetId.anyOf(lift(f.assets))).nonEmpty) &&
      (!lift(f.hasSubjects) || postingsOf(e).filter(p => p.subjectId.anyOf(lift(f.subjects))).nonEmpty) &&
      (!lift(f.hasTags) || tagsMatch(e.tags, f) || postingsOf(e).filter(p => tagsMatch(p.tags, f)).nonEmpty) &&
      (!lift(f.hasAmount) || postingsOf(e).filter(p => postingMatches(p.assetId, p.amount, f)).nonEmpty)

  // The postings of an account with the running balance in their asset over all of the account's postings; the window needs raw SQL, the cursor
  // and the filter are typed on top of it.
  private inline def windowedPostings(inline account: AccountId) = quote(
    sql"""SELECT p.wallet_id, p.entry_id, p.idx, p.datetime, p.asset_id, p.amount, p.subject_id, p.tags,
                 sum(p.amount) OVER (PARTITION BY p.asset_id ORDER BY p.datetime, p.entry_id, p.idx) AS balance
          FROM postings p
          WHERE p.account_id = ${lift(account)}""".as[Query[WindowedPosting]]
  )

  protected def insertEntryRow(r: EntryRow): IO[SQLException, Unit] = run(entryRows.insertValue(lift(r))).unit

  protected def insertPostingRows(rows: List[PostingRow]): IO[SQLException, Unit] =
    ZIO.when(rows.nonEmpty)(run(liftQuery(rows).foreach(r => postingRows.insertValue(r)))).unit

  protected def insertVersionRow(r: EntryVersionRow): IO[SQLException, Unit] = run(versionRows.insertValue(lift(r))).unit

  /** Takes the row lock of the entry for the rest of the transaction; empty when RLS shows no such entry. */
  protected def lockEntryRow(id: EntryId): IO[SQLException, Option[Int]] =
    run(quote(sql"SELECT version FROM entries WHERE id = ${lift(id)} FOR UPDATE".as[Query[Int]])).map(_.headOption)

  protected def entryRowById(id: EntryId): IO[SQLException, Option[EntryRow]] =
    run(entryRows.filter(_.id == lift(id))).map(_.headOption)

  protected def entryRowsByIds(ids: List[EntryId]): IO[SQLException, List[EntryRow]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else run(entryRows.filter(e => liftQuery(ids).contains(e.id)))

  protected def replaceEntryRow(r: EntryRow): IO[SQLException, Unit] =
    run(
      entryRows
        .filter(_.id == lift(r.id))
        .update(
          _.version     -> lift(r.version),
          _.datetime    -> lift(r.datetime),
          _.description -> lift(r.description),
          _.kind        -> lift(r.kind),
          _.tags        -> lift(r.tags),
          _.updatedBy   -> lift(r.updatedBy),
          _.updatedAt   -> lift(r.updatedAt)
        )
    ).unit

  protected def deletePostingRows(id: EntryId): IO[SQLException, Unit] = run(postingRows.filter(_.entryId == lift(id)).delete).unit

  protected def deleteEntryRow(id: EntryId): IO[SQLException, Unit] = run(entryRows.filter(_.id == lift(id)).delete).unit

  protected def postingRowsOf(ids: List[EntryId]): IO[SQLException, List[PostingRow]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else run(postingRows.filter(p => liftQuery(ids).contains(p.entryId)).sortBy(p => (p.entryId, p.idx)))

  protected def versionRowsOf(id: EntryId): IO[SQLException, List[EntryVersionRow]] =
    run(versionRows.filter(_.entryId == lift(id)).sortBy(_.version)(using Ord.desc))

  /**
   * The newest entries, at most `limit`, with a positive posting of `asset` on `account` that is `amount` when it is given: dated within `window`,
   * or, without one, whose description matches `search` or has such a posting when `amount` is given.
   */
  protected def inflowEntryRows(
      account: AccountId,
      asset: AssetId,
      window: Option[(Instant, Instant)],
      search: Option[String],
      amount: Option[Amount],
      limit: Int
  ): IO[SQLException, List[EntryRow]] = {
    val hasWindow = window.isDefined
    val from      = window.fold(Instant.EPOCH)(_._1)
    val until     = window.fold(Instant.EPOCH)(_._2)
    val hasSearch = search.isDefined
    val pattern   = search.fold("")(LedgerFilterSql.pattern)
    val hasAmount = amount.isDefined
    val value     = amount.getOrElse(Amount.unchecked(BigDecimal(0)))
    val zero      = Amount.unchecked(BigDecimal(0))
    run(
      entryRows
        .filter(e =>
          postingsOf(e).filter(p => p.accountId == lift(account) && p.assetId == lift(asset) && p.amount.above(lift(zero))).nonEmpty &&
            (!lift(hasWindow) || (e.datetime.atLeast(lift(from)) && e.datetime.below(lift(until)))) &&
            (!lift(hasSearch) || e.description.ilike(lift(pattern)) ||
              (lift(hasAmount) &&
                postingsOf(e).filter(p => p.accountId == lift(account) && p.assetId == lift(asset) && p.amount == lift(value)).nonEmpty))
        )
        .sortBy(e => (e.datetime, e.id))(using Ord(Ord.desc, Ord.desc))
        .take(lift(limit))
    )
  }

  /** Up to `limit + 1` entries past the cursor in its direction (newest first is the list order, so forward reads older ones). */
  protected def entryRowPage(f: LedgerFilterSql, page: PageRequest[EntryKey]): IO[SQLException, List[EntryRow]] = {
    val fetch = page.limit + 1
    page.cursor match {
      case None =>
        run(entryRows.filter(e => entryMatches(e, f)).sortBy(e => (e.datetime, e.id))(using Ord(Ord.desc, Ord.desc)).take(lift(fetch)))
      case Some(Cursor(key, Direction.Forward)) =>
        run(
          entryRows
            .filter(e => before(e.datetime, e.id)(lift(key.datetime), lift(key.id)) && entryMatches(e, f))
            .sortBy(e => (e.datetime, e.id))(using Ord(Ord.desc, Ord.desc))
            .take(lift(fetch))
        )
      case Some(Cursor(key, Direction.Backward)) =>
        run(
          entryRows
            .filter(e => after(e.datetime, e.id)(lift(key.datetime), lift(key.id)) && entryMatches(e, f))
            .sortBy(e => (e.datetime, e.id))(using Ord(Ord.asc, Ord.asc))
            .take(lift(fetch))
        )
    }
  }

  /** Sums of the current postings up to `at` per account and asset, zero sums left out. */
  protected def balanceRows(at: Instant, account: Option[AccountId]): IO[SQLException, List[BalanceRow]] = {
    val hasAccount = account.isDefined
    val accountId  = account.getOrElse(AccountId.fromLong(0L))
    run(
      postingRows
        .filter(p => p.datetime.atMost(lift(at)) && (!lift(hasAccount) || p.accountId == lift(accountId)))
        .groupByMap(p => (p.accountId, p.assetId))(p => (p.accountId, p.assetId, p.amount.total))
        .filter(r => r._3 != lift(Amount.unchecked(BigDecimal(0))))
        .sortBy(r => (r._1, r._2))
        .map(r => BalanceRow(r._1, r._2, r._3))
    )
  }

  /**
   * Up to `limit + 1` postings of an account past the cursor in its direction, newest first, each with the balance in its asset right after it. The
   * window runs over all of the account's postings of the asset; the cursor and the filter apply afterwards, and the filter's assets and amount
   * constrain the row's own posting as well as its entry.
   */
  protected def registerRecords(
      account: AccountId,
      f: LedgerFilterSql,
      page: PageRequest[RegisterKey]
  ): IO[SQLException, List[RegisterRecord]] = {
    val fetch         = page.limit + 1
    inline def joined = windowedPostings(account).join(entryRows).on((r, e) => r.walletId == e.walletId && r.entryId == e.id)
    page.cursor match {
      case None =>
        run(
          joined
            .filter((r, e) => entryMatches(e, f) && postingMatches(r.assetId, r.amount, f))
            .sortBy((r, _) => (r.datetime, r.entryId, r.idx))(using Ord(Ord.desc, Ord.desc, Ord.desc))
            .take(lift(fetch))
            .map((r, e) =>
              RegisterRecord(
                r.entryId,
                r.idx,
                r.datetime,
                r.assetId,
                r.amount,
                r.subjectId,
                r.tags,
                r.balance,
                e.version,
                e.description,
                e.kind,
                e.tags
              )
            )
        )
      case Some(Cursor(key, Direction.Forward)) =>
        run(
          joined
            .filter((r, e) =>
              before(r.datetime, r.entryId, r.idx)(lift(key.datetime), lift(key.entry), lift(key.idx)) &&
                entryMatches(e, f) && postingMatches(r.assetId, r.amount, f)
            )
            .sortBy((r, _) => (r.datetime, r.entryId, r.idx))(using Ord(Ord.desc, Ord.desc, Ord.desc))
            .take(lift(fetch))
            .map((r, e) =>
              RegisterRecord(
                r.entryId,
                r.idx,
                r.datetime,
                r.assetId,
                r.amount,
                r.subjectId,
                r.tags,
                r.balance,
                e.version,
                e.description,
                e.kind,
                e.tags
              )
            )
        )
      case Some(Cursor(key, Direction.Backward)) =>
        run(
          joined
            .filter((r, e) =>
              after(r.datetime, r.entryId, r.idx)(lift(key.datetime), lift(key.entry), lift(key.idx)) &&
                entryMatches(e, f) && postingMatches(r.assetId, r.amount, f)
            )
            .sortBy((r, _) => (r.datetime, r.entryId, r.idx))(using Ord(Ord.asc, Ord.asc, Ord.asc))
            .take(lift(fetch))
            .map((r, e) =>
              RegisterRecord(
                r.entryId,
                r.idx,
                r.datetime,
                r.assetId,
                r.amount,
                r.subjectId,
                r.tags,
                r.balance,
                e.version,
                e.description,
                e.kind,
                e.tags
              )
            )
        )
    }
  }

  // The counted postings: those on `Income` and `Expense` accounts that meet the filter's own dimensions, of the entries that match the filter.
  private inline def countedPostings(inline f: LedgerFilterSql) =
    postingRows
      .join(accountTypeRows)
      .on((p, a) => p.walletId == a.walletId && p.accountId == a.id)
      .filter((p, a) =>
        a.`type`.anyOfText(lift(CategoryTypes)) &&
          (!lift(f.hasCategories) || p.accountId.anyOf(lift(f.categories))) &&
          (!lift(f.hasSubjects) || p.subjectId.anyOf(lift(f.subjects))) &&
          (!lift(f.hasTags) || tagsMatch(p.tags, f) ||
            entryRows.filter(e => e.walletId == p.walletId && e.id == p.entryId && tagsMatch(e.tags, f)).nonEmpty) &&
          postingMatches(p.assetId, p.amount, f) &&
          (!lift(f.hasFrom) || p.datetime.atLeast(lift(f.from))) &&
          (!lift(f.hasUntil) || p.datetime.below(lift(f.until))) &&
          entryRows.filter(e => e.walletId == p.walletId && e.id == p.entryId && entryMatches(e, f)).nonEmpty
      )

  private inline def categoryTotalQuery(inline f: LedgerFilterSql) =
    countedPostings(f)
      .groupByMap((p, _) => (p.accountId, p.assetId))((p, _) => (p.accountId, p.assetId, p.amount.total))
      .sortBy(r => (r._1, r._2))
      .map(r => BalanceRow(r._1, r._2, r._3))

  /**
   * Sums of the counted postings per category and asset: those on `Income` and `Expense` accounts that meet the filter's categories, assets,
   * subjects, tags and amount themselves, of the entries that match the filter. Accounts, search, period and kinds describe the entry only; the
   * period is repeated on the postings, which share the entry's datetime, to read fewer of them.
   */
  protected def categoryTotalRows(f: LedgerFilterSql): IO[SQLException, List[CategoryTotal]] =
    run(categoryTotalQuery(f)).map(_.map(r => CategoryTotal(r.accountId, r.assetId, Total.unchecked(r.amount.value))))

  // Grouping by a local date needs raw SQL: with the zone as a parameter Postgres cannot tell the grouped expression from the selected one, so the
  // select list names its columns by position. The counted postings themselves stay the typed query above.
  private inline def countedFacts(inline f: LedgerFilterSql) =
    countedPostings(f).map((p, a) => (p.accountId, a.`type`, p.assetId, p.datetime, p.amount))

  /** The counted sums of `categoryTotalRows` per local day (in `zone`) as well. */
  protected def categoryDayRows(f: LedgerFilterSql, zone: Zone): IO[SQLException, List[CategoryDayRow]] =
    run(
      quote(
        sql"""SELECT c._1 AS account_id, c._3 AS asset_id, (c._4 AT TIME ZONE ${lift(zone.value)}::text)::date AS day, sum(c._5) AS amount
              FROM (${countedFacts(f)}) c
              GROUP BY 1, 2, 3""".as[Query[CategoryDayRow]]
      )
    )

  /** The counted sums per type of account (`Income` or `Expense`), asset and local day (in `zone`). */
  protected def flowDayRows(f: LedgerFilterSql, zone: Zone): IO[SQLException, List[FlowDayRow]] =
    run(
      quote(
        sql"""SELECT c._2 AS account_type, c._3 AS asset_id, (c._4 AT TIME ZONE ${lift(zone.value)}::text)::date AS day, sum(c._5) AS amount
              FROM (${countedFacts(f)}) c
              GROUP BY 1, 2, 3""".as[Query[FlowDayRow]]
      )
    )

  // The counted postings with the entry's own accounts (Asset, Liability and Equity without a system role) netted per asset from ALL postings of
  // the entry, not only the counted ones. The lateral aggregate returns exactly one row per posting, so no posting is ever repeated. The account
  // is looked for among the accounts whose net has the opposite sign in the posting's asset, else in any asset, else among all of them.
  private inline def countedAccountFacts(inline f: LedgerFilterSql) =
    countedPostings(f).map((p, a) => (p.walletId, p.entryId, p.assetId, p.datetime, p.amount, a.`type`))

  private inline def accountedFacts(inline f: LedgerFilterSql) = quote(
    sql"""SELECT l.source AS source, l.account_id AS account_id, c._6 AS account_type, c._3 AS asset_id, c._4 AS datetime, c._5 AS amount
          FROM (${countedAccountFacts(f)}) c
          CROSS JOIN LATERAL (
            SELECT CASE WHEN n.ids IS NULL THEN 'None' WHEN cardinality(n.ids) = 1 THEN 'Account' ELSE 'Several' END AS source,
                   CASE WHEN cardinality(n.ids) = 1 THEN n.ids[1] END AS account_id
            FROM (
              SELECT COALESCE(
                       array_agg(DISTINCT s.account_id) FILTER (WHERE s.asset_id = c._3 AND s.net * c._5 < 0),
                       array_agg(DISTINCT s.account_id) FILTER (WHERE s.net * c._5 < 0),
                       array_agg(DISTINCT s.account_id)
                     ) AS ids
              FROM (
                SELECT q.account_id, q.asset_id, sum(q.amount) AS net
                FROM postings q
                JOIN accounts x ON x.wallet_id = q.wallet_id AND x.id = q.account_id
                WHERE q.wallet_id = c._1 AND q.entry_id = c._2
                  AND x.type IN ('Asset', 'Liability', 'Equity') AND x.role IS NULL
                GROUP BY q.account_id, q.asset_id
              ) s
            ) n
          ) l""".as[Query[AccountedFact]]
  )

  /** The counted sums per account of a sum, type of category and asset. */
  protected def accountTotalRows(f: LedgerFilterSql): IO[SQLException, List[AccountSumRow]] =
    run(
      quote(
        sql"""SELECT c.source AS source, c.account_id AS account_id, c.account_type AS account_type, c.asset_id AS asset_id, sum(c.amount) AS amount
              FROM (${accountedFacts(f)}) c
              GROUP BY 1, 2, 3, 4""".as[Query[AccountSumRow]]
      )
    )

  /** The sums of `accountTotalRows` per local day (in `zone`) as well. */
  protected def accountDayRows(f: LedgerFilterSql, zone: Zone): IO[SQLException, List[AccountDaySumRow]] =
    run(
      quote(
        sql"""SELECT c.source AS source, c.account_id AS account_id, c.account_type AS account_type, c.asset_id AS asset_id,
                     (c.datetime AT TIME ZONE ${lift(zone.value)}::text)::date AS day, sum(c.amount) AS amount
              FROM (${accountedFacts(f)}) c
              GROUP BY 1, 2, 3, 4, 5""".as[Query[AccountDaySumRow]]
      )
    )

  /** The counted sums per subject of the posting itself (or none), type of category and asset. */
  protected def subjectTotalRows(f: LedgerFilterSql): IO[SQLException, List[SubjectSumRow]] =
    run(
      countedPostings(f)
        .groupByMap((p, a) => (p.subjectId, a.`type`, p.assetId))((p, a) => (p.subjectId, a.`type`, p.assetId, p.amount.total))
        .map(r => SubjectSumRow(r._1, r._2, r._3, r._4))
    )

  private inline def countedSubjectFacts(inline f: LedgerFilterSql) =
    countedPostings(f).map((p, a) => (p.subjectId, a.`type`, p.assetId, p.datetime, p.amount))

  /** The sums of `subjectTotalRows` per local day (in `zone`) as well. */
  protected def subjectDayRows(f: LedgerFilterSql, zone: Zone): IO[SQLException, List[SubjectDaySumRow]] =
    run(
      quote(
        sql"""SELECT c._1 AS subject_id, c._2 AS account_type, c._3 AS asset_id, (c._4 AT TIME ZONE ${lift(zone.value)}::text)::date AS day,
                     sum(c._5) AS amount
              FROM (${countedSubjectFacts(f)}) c
              GROUP BY 1, 2, 3, 4""".as[Query[SubjectDaySumRow]]
      )
    )

  // The postings of the entries that match the filter, whatever accounts and assets it names: an entry is counted whole.
  private inline def wholeEntryPostings(inline f: LedgerFilterSql) =
    postingRows.filter(p =>
      (!lift(f.hasFrom) || p.datetime.atLeast(lift(f.from))) &&
        (!lift(f.hasUntil) || p.datetime.below(lift(f.until))) &&
        entryRows.filter(e => e.walletId == p.walletId && e.id == p.entryId && entryMatches(e, f)).nonEmpty
    )

  private inline def conversionFacts(inline f: LedgerFilterSql, inline conversion: AccountId) =
    wholeEntryPostings(f).filter(p => p.accountId == lift(conversion)).map(p => (p.entryId, p.assetId, p.datetime, p.amount))

  /** The non-zero sums of the `conversion` account per matching entry, asset and local day (in `zone`). */
  protected def conversionDayRows(f: LedgerFilterSql, conversion: AccountId, zone: Zone): IO[SQLException, List[EntryDayRow]] =
    run(
      quote(
        sql"""SELECT c._1 AS entry_id, c._2 AS asset_id, (c._3 AT TIME ZONE ${lift(zone.value)}::text)::date AS day, sum(c._4) AS amount
              FROM (${conversionFacts(f, conversion)}) c
              GROUP BY 1, 2, 3
              HAVING sum(c._4) <> 0""".as[Query[EntryDayRow]]
      )
    )

  private inline def accountFacts(inline f: LedgerFilterSql, inline accounts: Seq[Long], inline without: Seq[Long]) =
    wholeEntryPostings(f)
      .filter(p =>
        p.accountId.anyOf(lift(accounts)) &&
          postingRows.filter(q => q.walletId == p.walletId && q.entryId == p.entryId && q.accountId.anyOf(lift(without))).isEmpty
      )
      .map(p => (p.accountId, p.assetId, p.datetime, p.amount))

  /**
   * The non-zero sums of the postings on `accounts` per account, asset and local day (in `zone`), of the matching entries without a posting on an
   * account of `without`.
   */
  protected def accountSumDayRows(
      f: LedgerFilterSql,
      accounts: Seq[Long],
      without: Seq[Long],
      zone: Zone
  ): IO[SQLException, List[CategoryDayRow]] =
    run(
      quote(
        sql"""SELECT c._1 AS account_id, c._2 AS asset_id, (c._3 AT TIME ZONE ${lift(zone.value)}::text)::date AS day, sum(c._4) AS amount
              FROM (${accountFacts(f, accounts, without)}) c
              GROUP BY 1, 2, 3
              HAVING sum(c._4) <> 0""".as[Query[CategoryDayRow]]
      )
    )

  private inline def balancePostings(inline accounts: Seq[Long], inline hasAccounts: Boolean, inline until: Instant) =
    postingRows
      .join(accountTypeRows)
      .on((p, a) => p.walletId == a.walletId && p.accountId == a.id)
      .filter((p, a) =>
        a.`type`.anyOfText(lift(BalanceTypes)) && p.datetime.atMost(lift(until)) && (!lift(hasAccounts) || p.accountId.anyOf(lift(accounts)))
      )
      .map((p, _) => (p.datetime, p.assetId, p.amount))

  /**
   * The change of the balances of the `Asset` and `Liability` accounts per local day (in `zone`) and asset, up to `until`; of the accounts in
   * `accounts` when they are given (none of them matches nothing).
   */
  protected def balanceDayRows(accounts: Option[Seq[Long]], until: Instant, zone: Zone): IO[SQLException, List[AssetDayRow]] = {
    val hasAccounts = accounts.isDefined
    val ids         = accounts.getOrElse(Nil)
    run(
      quote(
        sql"""SELECT (c._1 AT TIME ZONE ${lift(zone.value)}::text)::date AS day, c._2 AS asset_id, sum(c._3) AS amount
              FROM (${balancePostings(ids, hasAccounts, until)}) c
              GROUP BY 1, 2""".as[Query[AssetDayRow]]
      )
    )
  }

  /** The accounts of the entries other than `account`, in posting order. */
  protected def otherAccountsOf(ids: List[EntryId], account: AccountId): IO[SQLException, Map[EntryId, List[AccountId]]] =
    if (ids.isEmpty) ZIO.succeed(Map.empty)
    else
      run(postingRows.filter(p => liftQuery(ids).contains(p.entryId) && p.accountId != lift(account)).sortBy(p => (p.entryId, p.idx)))
        .map(_.groupMap(_.entryId)(_.accountId).view.mapValues(_.distinct).toMap)

  /**
   * The balance in the asset of each non-system `Asset` account at the end of each local day (in `zone`) on which it changed, by account, oldest
   * first.
   */
  protected def assetAccountsDailyBalanceRows(asset: AssetId, zone: Zone): IO[SQLException, List[AccountDailyBalance]] =
    run(
      quote(
        sql"""SELECT d.account_id AS account, d.day AS day, sum(d.delta) OVER (PARTITION BY d.account_id ORDER BY d.day) AS balance
                FROM (
                  SELECT p.account_id, (p.datetime AT TIME ZONE ${lift(zone.value)}::text)::date AS day, sum(p.amount) AS delta
                  FROM postings p
                  JOIN accounts a ON a.wallet_id = p.wallet_id AND a.id = p.account_id
                  WHERE a.type = 'Asset' AND a.role IS NULL AND p.asset_id = ${lift(asset)}::bigint
                  GROUP BY 1, 2
                ) d
                ORDER BY d.account_id, d.day""".as[Query[AccountDailyBalance]]
      )
    )

  /** The account's balance in the asset at the end of each local day (in `zone`) on which it changed, oldest first. */
  protected def dailyBalanceRows(account: AccountId, asset: AssetId, zone: Zone): IO[SQLException, List[DailyBalance]] =
    run(
      quote(
        sql"""SELECT d.day AS day, sum(d.delta) OVER (ORDER BY d.day) AS balance
                FROM (
                  SELECT (p.datetime AT TIME ZONE ${lift(zone.value)}::text)::date AS day, sum(p.amount) AS delta
                  FROM postings p
                  WHERE p.account_id = ${lift(account)}::bigint AND p.asset_id = ${lift(asset)}::bigint
                  GROUP BY 1
                ) d
                ORDER BY d.day""".as[Query[DailyBalance]]
      )
    )
}
