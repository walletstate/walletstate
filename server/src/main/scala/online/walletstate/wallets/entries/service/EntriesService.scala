package online.walletstate.wallets.entries.service

import online.walletstate.wallets.api.{LedgerFilter, TimeRange}
import online.walletstate.wallets.api.{AccountId, AccountRole, AccountType, Amount, AssetId, DraftProblem, EntryDescription, EntryId, EntryKind}
import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.paging.{Page, PageRequest}
import online.walletstate.common.time.WalletStateClock
import online.walletstate.wallets.accounts.domain.AccountOrder.folderKind
import online.walletstate.wallets.accounts.domain.{Account, AccountNotFound}
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.folders.domain.FolderKind
import online.walletstate.wallets.folders.service.FoldersService
import online.walletstate.wallets.assets.service.WalletAssetsService
import online.walletstate.wallets.entries.db.*
import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.management.service.WalletZones
import online.walletstate.common.values.Zone
import online.walletstate.wallets.subjects.service.SubjectsService
import zio.*

import java.sql.SQLException
import java.time.Instant
import java.time.temporal.ChronoUnit

type WriteErrors = EntryUnbalanced | EntryAccountNotFound | EntryAssetNotEnabled | EntryAssetNotSupported | EntryAccountRetired |
  EntrySubjectNotFound | EntrySubjectRetired
type SimpleErrors = WriteErrors | EntryFormAccountMismatch

trait EntriesService {
  def create(data: EntryData): WalletIO[WriteErrors, Entry]

  /** Creates an entry in the caller's wallet transaction; opens none. */
  def createInTransaction(data: EntryData): WalletIO[WriteErrors, Entry]

  /** The current entries among `ids`. Opens no transaction: it must run inside the caller's wallet transaction. */
  def entriesInTransaction(ids: List[EntryId]): UIO[List[Entry]]

  /**
   * The account's balance in the asset at the end of each local day in `zone` on which it changed. Opens no transaction: it must run inside the
   * caller's.
   */
  def dailyBalancesInTransaction(account: AccountId, asset: AssetId, zone: Zone): UIO[List[DailyBalance]]

  /**
   * The balance in the asset of every non-system `Asset` account at the end of each local day in `zone` on which it changed. Opens no transaction: it
   * must run inside the caller's.
   */
  def assetAccountsDailyBalancesInTransaction(asset: AssetId, zone: Zone): UIO[List[AccountDailyBalance]]

  /**
   * The sums of the counted postings per category and asset for each of `ranges`, in the same order, over the entries the filter selects with its own
   * period replaced by the range. Opens no transaction: it must run inside the caller's wallet transaction.
   */
  def categoryTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange]): WalletIO[Nothing, List[List[CategoryTotal]]]

  /**
   * The counted sums of `categoryTotalsInTransaction` split by local day in `zone`, for each of `ranges`. Opens no transaction: it must run inside
   * the caller's wallet transaction.
   */
  def categoryDayTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange], zone: Zone): WalletIO[Nothing, List[List[CategoryDayTotal]]]

  /**
   * The counted sums over `range` per type of account (`Income` or `Expense`), asset and local day in `zone`. Opens no transaction: it must run
   * inside the caller's wallet transaction.
   */
  def flowDayTotalsInTransaction(filter: LedgerFilter, range: TimeRange, zone: Zone): WalletIO[Nothing, List[FlowDayTotal]]

  /**
   * The sums of the counted postings per account of a sum, type of category and asset for each of `ranges`, in the same order, selected as
   * `categoryTotalsInTransaction` does. Opens no transaction: it must run inside the caller's wallet transaction.
   */
  def accountTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange]): WalletIO[Nothing, List[List[GroupTotal[AccountOfSum]]]]

  /** The sums of `accountTotalsInTransaction` split by local day in `zone`. Opens no transaction. */
  def accountDayTotalsInTransaction(
      filter: LedgerFilter,
      ranges: List[TimeRange],
      zone: Zone
  ): WalletIO[Nothing, List[List[GroupDayTotal[AccountOfSum]]]]

  /** The sums of the counted postings per subject of the posting itself, type of category and asset for each of `ranges`. Opens no transaction. */
  def subjectTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange]): WalletIO[Nothing, List[List[GroupTotal[SubjectOfSum]]]]

  /** The sums of `subjectTotalsInTransaction` split by local day in `zone`. Opens no transaction. */
  def subjectDayTotalsInTransaction(
      filter: LedgerFilter,
      ranges: List[TimeRange],
      zone: Zone
  ): WalletIO[Nothing, List[List[GroupDayTotal[SubjectOfSum]]]]

  /**
   * The non-zero sums of the `Conversion` account per entry, asset and local day in `zone`, for each of `ranges`, of the entries that match the
   * filter; a filter with categories or their folders selects none. Opens no transaction: it must run inside the caller's wallet transaction.
   */
  def conversionDayTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange], zone: Zone): WalletIO[Nothing, List[List[EntryDayTotal]]]

  /**
   * The non-zero sums of the postings on `accounts` per account, asset and local day in `zone`, for each of `ranges`, of the entries that match the
   * filter as in `conversionDayTotalsInTransaction` and have no posting on `Opening` or `Unsorted`. Opens no transaction.
   */
  def settledDayTotalsInTransaction(
      filter: LedgerFilter,
      accounts: List[AccountId],
      ranges: List[TimeRange],
      zone: Zone
  ): WalletIO[Nothing, List[List[GroupDayTotal[AccountId]]]]

  /**
   * The change of the balances of the `Asset` and `Liability` accounts per local day in `zone` and asset, up to `until`; of the given accounts only
   * when they are given. Opens no transaction: it must run inside the caller's.
   */
  def balanceChangesInTransaction(accounts: Option[Set[AccountId]], until: Instant, zone: Zone): UIO[List[AssetDayChange]]

  def update(id: EntryId, version: Int, data: EntryData): WalletIO[EntryNotFound | EntryVersionConflict | WriteErrors, Entry]

  /** Updates an entry in the caller's wallet transaction; opens none. */
  def updateInTransaction(id: EntryId, version: Int, data: EntryData): WalletIO[EntryNotFound | EntryVersionConflict | WriteErrors, Entry]

  /** Takes the row lock of the entry for the rest of the transaction and checks its version; the entry as it is now. Opens no transaction. */
  def lockedInTransaction(id: EntryId, version: Int): IO[EntryNotFound | EntryVersionConflict, Entry]

  /** The entry as it was at a superseded `version`, if the history has it. Opens no transaction. */
  def versionInTransaction(id: EntryId, version: Int): UIO[Option[Entry]]

  /** Locks the entry whatever its version and returns it; opens no transaction. */
  def lockCurrentInTransaction(id: EntryId): IO[EntryNotFound, Entry]

  /**
   * The newest entries (at most `InflowScope.Limit`) with a positive posting of `asset` on `account` that match the scope. Opens no transaction: it
   * must run inside the caller's wallet transaction.
   */
  def inflowsInTransaction(account: AccountId, asset: AssetId, scope: InflowScope): UIO[List[Entry]]
  def delete(id: EntryId, version: Int): WalletIO[EntryNotFound | EntryVersionConflict, Unit]

  /** Deletes an entry in the caller's wallet transaction as `delete` does; opens none. */
  def deleteInTransaction(id: EntryId, version: Int): WalletIO[EntryNotFound | EntryVersionConflict, Unit]

  /**
   * Replaces the contents of an entry with a new version, without the account, asset and subject checks: for contents that were in the ledger
   * already, which a retired account must not refuse. The balance rule still holds. Opens no transaction.
   */
  def replaceUncheckedInTransaction(
      id: EntryId,
      version: Int,
      data: EntryData
  ): WalletIO[EntryNotFound | EntryVersionConflict | EntryUnbalanced, Entry]

  /**
   * Brings a deleted entry back under its id with the version after its deletion marker, which stays in its history; the contents are not checked
   * against accounts, assets and subjects, as in `replaceUncheckedInTransaction`. Opens no transaction.
   */
  def restoreInTransaction(id: EntryId, data: EntryData): WalletIO[EntryUnbalanced, Entry]

  def createSimple(data: SimpleEntryData): WalletIO[SimpleErrors, Entry]
  def updateSimple(id: EntryId, version: Int, data: SimpleEntryData): WalletIO[EntryNotFound | EntryVersionConflict | SimpleErrors, Entry]

  def get(id: EntryId): WalletIO[EntryNotFound, Entry]

  /** A page of the entries that match the filter. */
  def list(filter: LedgerFilter, page: PageRequest[EntryKey]): WalletIO[Nothing, Page[Entry]]
  def versions(id: EntryId): WalletIO[EntryNotFound, List[EntryVersion]]

  def balances(at: Option[Instant], account: Option[AccountId]): WalletIO[AccountNotFound, List[AccountBalance]]

  /** The account's postings whose entry matches the filter, the balances still over all postings. */
  def register(account: AccountId, filter: LedgerFilter, page: PageRequest[RegisterKey]): WalletIO[AccountNotFound, Page[RegisterRow]]
}

final case class EntriesServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    accounts: AccountsService,
    walletAssets: WalletAssetsService,
    subjects: SubjectsService,
    folders: FoldersService,
    zones: WalletZones
) extends EntriesService,
      EntriesQueries {

  def create(data: EntryData): WalletIO[WriteErrors, Entry] = quill.inWallet(createInTransaction(data))

  def createInTransaction(data: EntryData): WalletIO[WriteErrors, Entry] =
    for {
      ctx <- ZIO.service[WalletContext]
      id  <- ids.next[EntryId]
      now <- WalletStateClock.now
      entry = Entry(id, ctx.wallet, 1, micros(data.datetime), data.description, data.kind, data.tags, ctx.user, now, data.postings)
      _ <- checked(None, data.postings) *> insert(entry)
    } yield entry

  def entriesInTransaction(ids: List[EntryId]): UIO[List[Entry]] =
    (for {
      rows     <- entryRowsByIds(ids)
      postings <- postingRowsOf(rows.map(_.id))
      byEntry = postings.groupBy(_.entryId)
    } yield rows.map(r => r.toEntry(byEntry.getOrElse(r.id, Nil)))).orDie

  def dailyBalancesInTransaction(account: AccountId, asset: AssetId, zone: Zone): UIO[List[DailyBalance]] =
    dailyBalanceRows(account, asset, zone).orDie

  def assetAccountsDailyBalancesInTransaction(asset: AssetId, zone: Zone): UIO[List[AccountDailyBalance]] =
    assetAccountsDailyBalanceRows(asset, zone).orDie

  def categoryTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange]): WalletIO[Nothing, List[List[CategoryTotal]]] =
    resolve(filter).flatMap { resolved =>
      ZIO.foreach(ranges) { range =>
        if (resolved.matchesNothing) ZIO.succeed(Nil)
        else categoryTotalRows(LedgerFilterSql.of(resolved.copy(range = range))).orDie
      }
    }

  def categoryDayTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange], zone: Zone): WalletIO[Nothing, List[List[CategoryDayTotal]]] =
    resolve(filter).flatMap { resolved =>
      ZIO.foreach(ranges) { range =>
        if (resolved.matchesNothing) ZIO.succeed(Nil)
        else categoryDayRows(LedgerFilterSql.of(resolved.copy(range = range)), zone).orDie.map(_.map(r =>
          CategoryDayTotal(r.accountId, r.assetId, r.day, Total.unchecked(r.amount.value))
        ))
      }
    }

  private def perRange[A](
      filter: LedgerFilter,
      ranges: List[TimeRange]
  )(read: LedgerFilterSql => IO[SQLException, List[A]]): WalletIO[Nothing, List[List[A]]] =
    resolve(filter).flatMap { resolved =>
      ZIO.foreach(ranges) { range =>
        if (resolved.matchesNothing) ZIO.succeed(Nil)
        else read(LedgerFilterSql.of(resolved.copy(range = range))).orDie
      }
    }

  def conversionDayTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange], zone: Zone): WalletIO[Nothing, List[List[EntryDayTotal]]] =
    accounts.conversionAccountInTransaction.flatMap { conversion =>
      perWholeRange(filter, ranges)(f =>
        conversionDayRows(f, conversion, zone).map(_.map(r => EntryDayTotal(r.entryId, r.assetId, r.day, Total.unchecked(r.amount.value))))
      )
    }

  def settledDayTotalsInTransaction(
      filter: LedgerFilter,
      accountIds: List[AccountId],
      ranges: List[TimeRange],
      zone: Zone
  ): WalletIO[Nothing, List[List[GroupDayTotal[AccountId]]]] =
    if (accountIds.isEmpty) ZIO.succeed(ranges.map(_ => Nil))
    else
      for {
        opening  <- accounts.systemAccountInTransaction(AccountRole.Opening)
        unsorted <- accounts.systemAccountInTransaction(AccountRole.Unsorted)
        sums     <- perWholeRange(filter, ranges)(f =>
          accountSumDayRows(f, accountIds.map(_.toLong), List(opening.toLong, unsorted.toLong), zone).map(
            _.map(r => GroupDayTotal(r.accountId, r.assetId, r.day, Total.unchecked(r.amount.value)))
          )
        )
      } yield sums

  // A filter with categories selects no entry as a whole.
  private def perWholeRange[A](
      filter: LedgerFilter,
      ranges: List[TimeRange]
  )(read: LedgerFilterSql => IO[SQLException, List[A]]): WalletIO[Nothing, List[List[A]]] =
    resolve(filter).flatMap { resolved =>
      ZIO.foreach(ranges) { range =>
        if (resolved.matchesNothing || resolved.categories.isDefined) ZIO.succeed(Nil)
        else read(LedgerFilterSql.of(resolved.copy(range = range))).orDie
      }
    }

  def accountTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange]): WalletIO[Nothing, List[List[GroupTotal[AccountOfSum]]]] =
    perRange(filter, ranges)(f =>
      accountTotalRows(f).map(_.map(r => GroupTotal(AccountOfSum(r.source, r.accountId, r.accountType), r.assetId, Total.unchecked(r.amount.value))))
    )

  def accountDayTotalsInTransaction(
      filter: LedgerFilter,
      ranges: List[TimeRange],
      zone: Zone
  ): WalletIO[Nothing, List[List[GroupDayTotal[AccountOfSum]]]] =
    perRange(filter, ranges)(f =>
      accountDayRows(f, zone).map(
        _.map(r => GroupDayTotal(AccountOfSum(r.source, r.accountId, r.accountType), r.assetId, r.day, Total.unchecked(r.amount.value)))
      )
    )

  def subjectTotalsInTransaction(filter: LedgerFilter, ranges: List[TimeRange]): WalletIO[Nothing, List[List[GroupTotal[SubjectOfSum]]]] =
    perRange(filter, ranges)(f =>
      subjectTotalRows(f).map(_.map(r => GroupTotal(SubjectOfSum(r.subjectId, r.accountType), r.assetId, Total.unchecked(r.amount.value))))
    )

  def subjectDayTotalsInTransaction(
      filter: LedgerFilter,
      ranges: List[TimeRange],
      zone: Zone
  ): WalletIO[Nothing, List[List[GroupDayTotal[SubjectOfSum]]]] =
    perRange(filter, ranges)(f =>
      subjectDayRows(f, zone).map(
        _.map(r => GroupDayTotal(SubjectOfSum(r.subjectId, r.accountType), r.assetId, r.day, Total.unchecked(r.amount.value)))
      )
    )

  def flowDayTotalsInTransaction(filter: LedgerFilter, range: TimeRange, zone: Zone): WalletIO[Nothing, List[FlowDayTotal]] =
    resolve(filter).flatMap { resolved =>
      if (resolved.matchesNothing) ZIO.succeed(Nil)
      else flowDayRows(LedgerFilterSql.of(resolved.copy(range = range)), zone).orDie.map(_.map(r =>
        FlowDayTotal(r.accountType, r.assetId, r.day, Total.unchecked(r.amount.value))
      ))
    }

  def balanceChangesInTransaction(accounts: Option[Set[AccountId]], until: Instant, zone: Zone): UIO[List[AssetDayChange]] =
    if (accounts.exists(_.isEmpty)) ZIO.succeed(Nil)
    else
      balanceDayRows(accounts.map(_.toList.map(_.toLong)), until, zone).orDie.map(_.map(r =>
        AssetDayChange(r.day, r.assetId, Total.unchecked(r.amount.value))
      ))

  def update(id: EntryId, version: Int, data: EntryData): WalletIO[EntryNotFound | EntryVersionConflict | WriteErrors, Entry] =
    quill.inWallet(updateInTransaction(id, version, data))

  def updateInTransaction(id: EntryId, version: Int, data: EntryData): WalletIO[EntryNotFound | EntryVersionConflict | WriteErrors, Entry] =
    lockedCurrent(id, version).flatMap(replace(_, data.postings, data.datetime, data.description, data.kind, data.tags))

  def lockedInTransaction(id: EntryId, version: Int): IO[EntryNotFound | EntryVersionConflict, Entry] = lockedCurrent(id, version)

  def lockCurrentInTransaction(id: EntryId): IO[EntryNotFound, Entry] =
    lockEntryRow(id).orDie.someOrFail(EntryNotFound(id)) *> currentOf(id).orDie.someOrFail(EntryNotFound(id))

  def versionInTransaction(id: EntryId, version: Int): UIO[Option[Entry]] =
    versionRowsOf(id).orDie.map(_.find(r => r.version == version && !r.deleted).flatMap(_.toVersion.entry))

  def inflowsInTransaction(account: AccountId, asset: AssetId, scope: InflowScope): UIO[List[Entry]] =
    (for {
      rows <- scope match {
        case InflowScope.Between(from, until)  => inflowEntryRows(account, asset, Some((from, until)), None, None, InflowScope.Limit)
        case InflowScope.Matching(text, value) =>
          inflowEntryRows(account, asset, None, Some(text), value.map(Amount.unchecked), InflowScope.Limit)
      }
      postings <- postingRowsOf(rows.map(_.id))
      byEntry = postings.groupBy(_.entryId)
    } yield rows.map(r => r.toEntry(byEntry.getOrElse(r.id, Nil)))).orDie

  def delete(id: EntryId, version: Int): WalletIO[EntryNotFound | EntryVersionConflict, Unit] = quill.inWallet(deleteInTransaction(id, version))

  def deleteInTransaction(id: EntryId, version: Int): WalletIO[EntryNotFound | EntryVersionConflict, Unit] =
    for {
      ctx     <- ZIO.service[WalletContext]
      now     <- WalletStateClock.now
      current <- lockedCurrent(id, version)
      _       <- insertVersionRow(EntryVersionRow.superseded(current)).orDie
      _       <- insertVersionRow(EntryVersionRow.marker(ctx.wallet, id, version + 1, ctx.user, now)).orDie
      _       <- deleteEntryRow(id).orDie
    } yield ()

  def replaceUncheckedInTransaction(
      id: EntryId,
      version: Int,
      data: EntryData
  ): WalletIO[EntryNotFound | EntryVersionConflict | EntryUnbalanced, Entry] =
    for {
      current <- lockedCurrent(id, version)
      _       <- balanced(data.postings)
      next    <- write(current, data.postings, data.datetime, data.description, data.kind, data.tags)
    } yield next

  def restoreInTransaction(id: EntryId, data: EntryData): WalletIO[EntryUnbalanced, Entry] =
    for {
      ctx  <- ZIO.service[WalletContext]
      now  <- WalletStateClock.now
      _    <- balanced(data.postings)
      past <- versionRowsOf(id).orDie
      last <- ZIO
        .fromOption(past.headOption.filter(_.deleted))
        .orElse(ZIO.die(new IllegalStateException(s"Entry ${id.toLong} was not deleted, so it cannot be restored")))
      entry = Entry(id, ctx.wallet, last.version + 1, micros(data.datetime), data.description, data.kind, data.tags, ctx.user, now, data.postings)
      _ <- insert(entry)
    } yield entry

  def createSimple(data: SimpleEntryData): WalletIO[SimpleErrors, Entry] =
    for {
      ctx   <- ZIO.service[WalletContext]
      id    <- ids.next[EntryId]
      now   <- WalletStateClock.now
      entry <- quill.inWallet[Any, SimpleErrors, Entry](
        for {
          postings <- mapped(data.form)
          entry = Entry(
            id,
            ctx.wallet,
            1,
            micros(data.datetime),
            data.description,
            Some(data.form.kind),
            data.tags,
            ctx.user,
            now,
            postings
          )
          _ <- checked(None, postings) *> insert(entry)
        } yield entry
      )
    } yield entry

  def updateSimple(id: EntryId, version: Int, data: SimpleEntryData): WalletIO[EntryNotFound | EntryVersionConflict | SimpleErrors, Entry] =
    quill.inWallet(
      for {
        current  <- lockedCurrent(id, version)
        postings <- mapped(data.form)
        entry    <- replace(current, postings, data.datetime, data.description, Some(data.form.kind), data.tags)
      } yield entry
    )

  def get(id: EntryId): WalletIO[EntryNotFound, Entry] =
    quill.inWallet(currentOf(id)).orDie.someOrFail(EntryNotFound(id))

  def list(filter: LedgerFilter, page: PageRequest[EntryKey]): WalletIO[Nothing, Page[Entry]] =
    quill.inWallet(
      for {
        resolved <- resolve(filter)
        rows     <- if (resolved.matchesNothing) ZIO.succeed(Nil) else entryRowPage(LedgerFilterSql.of(resolved), page).orDie
        postings <- postingRowsOf(rows.take(page.limit).map(_.id)).orDie
        byEntry = postings.groupBy(_.entryId)
      } yield Page.of(rows.map(r => r.toEntry(byEntry.getOrElse(r.id, Nil))), page)(e => EntryKey(e.datetime, e.id))
    )

  def versions(id: EntryId): WalletIO[EntryNotFound, List[EntryVersion]] =
    quill.inWallet(
      for {
        current <- currentOf(id)
        past    <- versionRowsOf(id)
      } yield current.map(e => EntryVersion(e.version, Some(e), e.updatedBy, e.updatedAt)).toList ++ past.map(_.toVersion)
    ).orDie.filterOrFail(_.nonEmpty)(EntryNotFound(id))

  def balances(at: Option[Instant], account: Option[AccountId]): WalletIO[AccountNotFound, List[AccountBalance]] =
    for {
      now  <- WalletStateClock.now
      rows <- quill.inWallet[Any, AccountNotFound, List[BalanceRow]](
        ZIO.foreachDiscard(account)(known).zipRight(balanceRows(at.getOrElse(now), account).orDie)
      )
    } yield rows.map(r => AccountBalance(r.accountId, r.assetId, r.amount))

  def register(account: AccountId, filter: LedgerFilter, page: PageRequest[RegisterKey]): WalletIO[AccountNotFound, Page[RegisterRow]] =
    quill.inWallet(
      for {
        _        <- known(account)
        resolved <- resolve(filter)
        records  <- if (resolved.matchesNothing) ZIO.succeed(Nil) else registerRecords(account, LedgerFilterSql.of(resolved), page).orDie
        others   <- otherAccountsOf(records.take(page.limit).map(_.entryId).distinct, account).orDie
      } yield Page.of(records.map(r => r.toRow(others.getOrElse(r.entryId, Nil))), page)(r => RegisterKey(r.datetime, r.entry, r.idx))
    )

  // The period at the time of the request and the folders as they are now; any folder the wallet does not have makes the whole filter match nothing.
  private def resolve(filter: LedgerFilter): WalletIO[Nothing, ResolvedLedgerFilter] =
    for {
      now   <- Clock.instant
      zone  <- zones.inTransaction
      found <- if (filter.folders.isEmpty) ZIO.succeed(Nil) else folders.withDescendantsInTransaction(filter.folders)
      inKinds         = (kinds: List[FolderKind]) => found.filter(f => kinds.contains(f.kind)).map(_.id).toSet
      accountFolders  = inKinds(List(FolderKind.Accounts))
      categoryFolders = inKinds(List(FolderKind.Income, FolderKind.Expense))
      assetFolders    = inKinds(List(FolderKind.Assets))
      subjectFolders  = inKinds(List(FolderKind.Subjects))
      inAccounts   <- ZIO.foreach(Option.when(accountFolders.nonEmpty)(accountFolders))(accounts.inFoldersInTransaction)
      inCategories <- ZIO.foreach(Option.when(categoryFolders.nonEmpty)(categoryFolders))(accounts.inFoldersInTransaction)
      inAssets     <- ZIO.foreach(Option.when(assetFolders.nonEmpty)(assetFolders))(walletAssets.inFoldersInTransaction)
      inSubjects   <- ZIO.foreach(Option.when(subjectFolders.nonEmpty)(subjectFolders))(subjects.inFoldersInTransaction)
    } yield ResolvedLedgerFilter(
      filter.search,
      filter.timeRange(now, zone),
      Option.when(filter.kinds.nonEmpty)(filter.kinds.toSet),
      dimension(filter.accounts, inAccounts),
      dimension(filter.categories, inCategories),
      dimension(filter.assets, inAssets),
      dimension(filter.subjects, inSubjects),
      filter.tags,
      filter.amount,
      filter.folders.exists(id => !found.exists(_.id == id))
    )

  private def dimension[A](chosen: List[A], expanded: Option[Set[A]]): Option[Set[A]] =
    Option.when(chosen.nonEmpty || expanded.isDefined)(chosen.toSet ++ expanded.getOrElse(Set.empty))

  // Stored timestamps have microsecond precision.
  private def micros(at: Instant): Instant = at.truncatedTo(ChronoUnit.MICROS)

  private def known(account: AccountId): IO[AccountNotFound, Unit] =
    accounts.accountsInTransaction(List(account)).filterOrFail(_.nonEmpty)(AccountNotFound(account)).unit

  private def currentOf(id: EntryId): IO[java.sql.SQLException, Option[Entry]] =
    entryRowById(id).flatMap {
      case None      => ZIO.none
      case Some(row) => postingRowsOf(List(id)).map(ps => Some(row.toEntry(ps)))
    }

  // Locks the entry and checks the version the client edited; the entry as it is now.
  private def lockedCurrent(id: EntryId, version: Int): IO[EntryNotFound | EntryVersionConflict, Entry] =
    for {
      locked  <- lockEntryRow(id).orDie.someOrFail(EntryNotFound(id))
      _       <- ZIO.fail(EntryVersionConflict(id, locked)).when(locked != version)
      current <- currentOf(id).orDie.someOrFail(EntryNotFound(id))
    } yield current

  private def insert(entry: Entry): UIO[Unit] = (insertEntryRow(EntryRow.of(entry)) *> insertPostingRows(PostingRow.of(entry))).orDie

  private def replace(
      current: Entry,
      postings: List[Posting],
      datetime: Instant,
      description: Option[EntryDescription],
      kind: Option[EntryKind],
      tags: online.walletstate.common.values.Tags
  ): ZIO[WalletContext, EntryNotFound | EntryVersionConflict | WriteErrors, Entry] =
    checked(Some(current), postings) *> write(current, postings, datetime, description, kind, tags)

  private def write(
      current: Entry,
      postings: List[Posting],
      datetime: Instant,
      description: Option[EntryDescription],
      kind: Option[EntryKind],
      tags: online.walletstate.common.values.Tags
  ): ZIO[WalletContext, Nothing, Entry] =
    for {
      ctx <- ZIO.service[WalletContext]
      now <- WalletStateClock.now
      next = current.copy(
        version = current.version + 1,
        datetime = micros(datetime),
        description = description,
        kind = kind,
        tags = tags,
        updatedBy = ctx.user,
        updatedAt = now,
        postings = postings
      )
      _ <- insertVersionRow(EntryVersionRow.superseded(current)).orDie
      _ <- (replaceEntryRow(EntryRow.of(next)) *> deletePostingRows(current.id) *> insertPostingRows(PostingRow.of(next))).orDie
    } yield next

  private def balanced(postings: List[Posting]): IO[EntryUnbalanced, Unit] = {
    val unbalanced = Ledger.imbalances(postings)
    ZIO.fail(EntryUnbalanced(unbalanced)).when(unbalanced.nonEmpty).unit
  }

  // The balance rule first, then the accounts, assets and subjects the entry adds to the ones it already had.
  private def checked(previous: Option[Entry], postings: List[Posting]): IO[WriteErrors, Unit] =
    for {
      _ <- balanced(postings)
      pairs = Ledger.references(previous, postings)
      found   <- accounts.accountsInTransaction(pairs.map(_._1).distinct)
      enabled <- walletAssets.enabledInTransaction(pairs.map(_._2).distinct)
      _       <- ZIO.foreachDiscard(Ledger.referenceProblems(pairs, found.map(a => a.id -> a.ref).toMap, enabled).headOption)(refused)
      wanted = Ledger.subjectReferences(previous, postings)
      known <- subjects.subjectsInTransaction(wanted)
      bySubject = known.map(s => s.id -> s).toMap
      _ <- ZIO.foreachDiscard(wanted)(s => ZIO.fail(EntrySubjectNotFound(s)).unless(bySubject.contains(s)))
      _ <- ZIO.foreachDiscard(wanted)(s => ZIO.fail(EntrySubjectRetired(s)).unless(bySubject(s).isActive))
    } yield ()

  private def refused(problem: DraftProblem): IO[WriteErrors, Nothing] = problem match {
    case DraftProblem.AccountMissing(a)       => ZIO.fail(EntryAccountNotFound(a))
    case DraftProblem.AssetNotEnabled(a)      => ZIO.fail(EntryAssetNotEnabled(a))
    case DraftProblem.AssetNotSupported(c, a) => ZIO.fail(EntryAssetNotSupported(c, a))
    case DraftProblem.AccountRetired(a)       => ZIO.fail(EntryAccountRetired(a))
    case DraftProblem.Unbalanced(imbalances)  => ZIO.fail(EntryUnbalanced(imbalances))
  }

  // The postings of a form, after the types of its accounts are checked.
  private def mapped(form: SimpleForm): IO[SimpleErrors, List[Posting]] = {
    val fields: List[(String, AccountId, Boolean)] = form match {
      case f: SimpleForm.Spending => List(("account", f.account, true), ("category", f.category, false))
      case f: SimpleForm.Income   => List(("account", f.account, true), ("category", f.category, false))
      case f: SimpleForm.Transfer => List(("from", f.from, true), ("to", f.to, true)) ++ f.fee.map(x => ("fee.category", x.category, false))
      case f: SimpleForm.Exchange =>
        List(("from.account", f.from.account, true), ("to.account", f.to.account, true)) ++ f.fee.map(x => ("fee.category", x.category, false))
    }
    val expected: Map[String, AccountType] = Map(
      "category"     -> (if (form.kind == EntryKind.Income) AccountType.Income else AccountType.Expense),
      "fee.category" -> AccountType.Expense
    )
    for {
      found <- accounts.accountsInTransaction(fields.map(_._2).distinct)
      byId = found.map(a => a.id -> a).toMap
      _ <- ZIO.foreachDiscard(fields) { (field, id, isAccount) =>
        val check: IO[SimpleErrors, Unit] = byId.get(id) match {
          case None    => ZIO.fail(EntryAccountNotFound(id))
          case Some(a) => ZIO.fail(EntryFormAccountMismatch(field, id)).unless(fits(a, isAccount, expected.get(field))).unit
        }
        check
      }
      conversion <- form match {
        case _: SimpleForm.Exchange => accounts.conversionAccountInTransaction
        case _                      => ZIO.succeed(fields.head._2)
      }
    } yield Ledger.postings(form, conversion)
  }

  // A form's own account is an Asset, Liability or Equity account without a role; a category is of the type the form needs.
  private def fits(account: Account, isAccount: Boolean, category: Option[AccountType]): Boolean =
    if (isAccount) !account.isSystem && account.`type`.folderKind == FolderKind.Accounts
    else category.contains(account.`type`)
}

object EntriesServiceLive {
  val layer = ZLayer.fromFunction(EntriesServiceLive.apply)
}
