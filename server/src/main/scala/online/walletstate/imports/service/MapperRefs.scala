package online.walletstate.imports.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.values.Zone
import online.walletstate.imports.db.ImportsQueries
import online.walletstate.imports.domain.*
import online.walletstate.wallets.api.{AccountId, AccountRole, EntryDrafts, LedgerRefs}
import zio.*

import java.time.ZoneId

/** One extracted row and what the mapper made of it. */
final case class MappedRow(row: Row, outcome: PreviewOutcome)

/** `total` rows were extracted; `rows` are the first ones, mapped. */
final case class MappedPayload(total: Int, rows: List[MappedRow])

/** What running a mapper takes: its lookups, the wallet's accounts and zone, and the ledger's check of the drafts. */
trait MapperRefs extends ImportsQueries {
  def refs: LedgerRefs
  def drafts: EntryDrafts

  // The lookups the bindings use, by id; `lock` also keeps them from being deleted until the transaction ends.
  protected def usedLookups(bindings: Bindings, lock: Boolean): IO[LookupRefErrors, Map[LookupId, Lookup]] = {
    val wanted = bindings.lookups.toList.sortBy(_.toLong)
    for {
      _     <- ZIO.when(lock)(lockLookupsShared(wanted).orDie)
      found <- lookupsByIds(wanted).orDie.map(_.map(l => l.id -> l).toMap)
      _     <- ZIO.foreachDiscard(wanted.find(!found.contains(_)))(l => ZIO.fail(MapperLookupNotFound(l)))
      checks = bindings.account.lookup.toList.map(_ -> LookupTarget.Account) ++
        bindings.asset.flatMap(_.lookup).toList.map(_ -> LookupTarget.Asset) ++
        bindings.counterpart.map(_.lookup).toList.map(_ -> LookupTarget.Account)
      _ <- ZIO.foreachDiscard(checks.find((l, t) => found(l).target != t))((l, t) => ZIO.fail(MapperLookupWrongTarget(l, t)))
    } yield found
  }

  /** Extracts the rows of a payload and maps the first `maxRows` into drafts checked against the ledger; stores nothing. */
  protected def mapPayload(
      format: MapperFormat,
      extract: ExtractConfig,
      bindings: Bindings,
      payload: String,
      maxRows: Int
  ): WalletIO[LookupRefErrors | MapperSampleUnreadable, MappedPayload] =
    for {
      lookups <- quill.inWallet[Any, LookupRefErrors, Map[LookupId, Lookup]](usedLookups(bindings, lock = false))
      zone    <- refs.zone
      named = lookups.values.filter(_.target == LookupTarget.Account).flatMap(l => (l.entries.map(_.target) ++ l.defaultId.toList)).toSet
      accounts <- refs.accounts(named.map(t => AccountId.fromLong(t.toLong)) ++ bindings.accounts).map(_.map(a => a.id -> a).toMap)
      unsorted <- refs.systemAccount(AccountRole.Unsorted)
      rows     <- ZIO.fromEither(PayloadExtraction.rows(format, extract, payload, zoneId(zone)))
      shown    = rows.take(maxRows)
      outcomes = shown.map(Mapping.map(_, bindings, lookups, accounts, unsorted))
      toCheck  = outcomes.collect { case RowOutcome.Drafted(draft) => draft }
      problems <- if (toCheck.isEmpty) ZIO.succeed(Nil) else drafts.check(toCheck)
    } yield {
      val byDraft = problems.iterator
      MappedPayload(
        rows.size,
        shown.zip(outcomes).map { (row, outcome) =>
          MappedRow(
            row,
            outcome match {
              case RowOutcome.Drafted(draft)  => PreviewOutcome.Drafted(DraftView.of(draft), byDraft.next())
              case RowOutcome.Skipped(reason) => PreviewOutcome.Skipped(reason)
            }
          )
        }
      )
    }

  private def zoneId(zone: Zone): ZoneId = ZoneId.of(Zone.value(zone))
}
