package online.walletstate.imports.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.imports.db.ImportsQueries
import online.walletstate.imports.domain.*
import online.walletstate.wallets.api.{AccountId, AssetId, LedgerRefs}
import zio.*

import java.sql.SQLException
import java.util.Locale

type LookupWriteErrors = LookupNameTaken | LookupAccountNotFound | LookupAssetNotEnabled

trait LookupsService {

  /** The wallet's lookups by name. */
  def list: WalletIO[Nothing, List[Lookup]]
  def get(id: LookupId): WalletIO[LookupNotFound, Lookup]
  def create(data: NewLookup): WalletIO[LookupWriteErrors | LookupLimitReached, Lookup]
  def update(id: LookupId, edit: LookupEdit): WalletIO[LookupNotFound | LookupWriteErrors, Lookup]
  def delete(id: LookupId): WalletIO[LookupNotFound | LookupInUse, Unit]
}

final case class LookupsServiceLive(quill: WalletStateQuill, ids: IdGenerator, refs: LedgerRefs) extends LookupsService, ImportsQueries {

  def list: WalletIO[Nothing, List[Lookup]] = quill.inWallet(allLookups).orDie.map(_.sortBy(l => LookupName.value(l.name).toLowerCase(Locale.ROOT)))

  def get(id: LookupId): WalletIO[LookupNotFound, Lookup] = quill.inWallet(lookupById(id)).orDie.someOrFail(LookupNotFound(id))

  def create(data: NewLookup): WalletIO[LookupWriteErrors | LookupLimitReached, Lookup] =
    for {
      ctx <- ZIO.service[WalletContext]
      id  <- ids.next[LookupId]
      _   <- checkTargets(data.target, data.entries, data.default)
      lookup = Lookup(id, ctx.wallet, data.name, data.target, data.default, data.entries)
      _ <- quill.inWallet[Any, LookupNameTaken | LookupLimitReached, Unit](
        for {
          _     <- lockImports(ImportsQueries.LookupsKind).orDie
          count <- allLookups.orDie.map(_.size)
          _     <- ZIO.fail(LookupLimitReached(Lookup.MaxLookups)).when(count >= Lookup.MaxLookups)
          _     <- nameTaken(data.name)(insertLookup(lookup))
        } yield ()
      )
    } yield lookup

  def update(id: LookupId, edit: LookupEdit): WalletIO[LookupNotFound | LookupWriteErrors, Lookup] =
    for {
      current <- get(id)
      _       <- checkTargets(current.target, edit.entries, edit.default)
      next = current.copy(name = edit.name, entries = edit.entries, defaultId = edit.default)
      _ <- quill.inWallet[Any, LookupNotFound | LookupNameTaken, Unit](
        for {
          found <- lockLookupExclusive(id).orDie
          _     <- ZIO.fail(LookupNotFound(id)).unless(found)
          _     <- nameTaken(edit.name)(updateLookup(next))
        } yield ()
      )
    } yield next

  def delete(id: LookupId): WalletIO[LookupNotFound | LookupInUse, Unit] =
    quill.inWallet[Any, LookupNotFound | LookupInUse, Unit](
      for {
        found   <- lockLookupExclusive(id).orDie
        _       <- ZIO.fail(LookupNotFound(id)).unless(found)
        mappers <- mappersUsing(id).orDie
        _       <- ZIO.fail(LookupInUse(id, mappers)).when(mappers.nonEmpty)
        _       <- deleteLookup(id).orDie
      } yield ()
    )

  // The wallet's accounts and assets are read before the write transaction: the ids are logical references, nothing locks them.
  private def checkTargets(
      target: LookupTarget,
      entries: List[LookupEntry],
      default: Option[TargetId]
  ): WalletIO[LookupAccountNotFound | LookupAssetNotEnabled, Unit] = {
    val named = entries.map(_.target) ++ default.toList
    target match {
      case LookupTarget.Account =>
        val accounts = named.map(t => AccountId.fromLong(t.toLong))
        refs.accounts(accounts.toSet).flatMap { found =>
          val usable = found.filter(a => a.isActive && !a.isSystem).map(_.id).toSet
          ZIO.foreachDiscard(accounts.find(!usable.contains(_)))(a => ZIO.fail(LookupAccountNotFound(a)))
        }
      case LookupTarget.Asset =>
        val assets = named.map(t => AssetId.fromLong(t.toLong))
        refs.enabledAssets(assets.toSet).flatMap { enabled =>
          ZIO.foreachDiscard(assets.find(!enabled.contains(_)))(a => ZIO.fail(LookupAssetNotEnabled(a)))
        }
    }
  }

  private def nameTaken[A](name: LookupName)(io: IO[SQLException, A]): IO[LookupNameTaken, A] =
    io.catchAll(e => if (e.getSQLState == "23505") ZIO.fail(LookupNameTaken(name)) else ZIO.die(e))
}

object LookupsServiceLive {
  val layer = ZLayer.fromFunction(LookupsServiceLive.apply)
}
