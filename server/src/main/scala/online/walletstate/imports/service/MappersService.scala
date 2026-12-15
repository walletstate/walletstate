package online.walletstate.imports.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.imports.db.{ImportsQueries, IngestQueries}
import online.walletstate.imports.domain.*
import online.walletstate.wallets.api.{AccountId, AccountRef, AccountType, EntryDrafts, LedgerRefs}
import zio.*

import java.sql.SQLException
import java.util.Locale

type LookupRefErrors    = MapperLookupNotFound | MapperLookupWrongTarget
type WalletRefErrors    = MapperAccountNotFound | MapperAccountWrongType | MapperAssetNotEnabled
type MapperWriteErrors  = MapperNameTaken | LookupRefErrors | WalletRefErrors
type MapperPreviewError = LookupRefErrors | WalletRefErrors | MapperSampleUnreadable

trait MappersService {

  /** The wallet's mappers by name. */
  def list: WalletIO[Nothing, List[Mapper]]
  def get(id: MapperId): WalletIO[MapperNotFound, Mapper]
  def create(data: MapperData): WalletIO[MapperWriteErrors | MapperLimitReached, Mapper]
  def update(id: MapperId, data: MapperData): WalletIO[MapperNotFound | MapperFieldInUse | MapperWriteErrors, Mapper]
  def delete(id: MapperId): WalletIO[MapperNotFound | MapperInUse, Unit]

  /** Runs a mapper, saved or not, over a sample; stores nothing. */
  def preview(data: MapperData, sample: String): WalletIO[MapperPreviewError, MapperPreview]
}

final case class MappersServiceLive(quill: WalletStateQuill, ids: IdGenerator, refs: LedgerRefs, drafts: EntryDrafts)
    extends MappersService,
      MapperRefs,
      IngestQueries {

  def list: WalletIO[Nothing, List[Mapper]] = quill.inWallet(allMappers).orDie.map(_.sortBy(m => MapperName.value(m.name).toLowerCase(Locale.ROOT)))

  def get(id: MapperId): WalletIO[MapperNotFound, Mapper] = quill.inWallet(mapperById(id)).orDie.someOrFail(MapperNotFound(id))

  def create(data: MapperData): WalletIO[MapperWriteErrors | MapperLimitReached, Mapper] =
    for {
      ctx <- ZIO.service[WalletContext]
      id  <- ids.next[MapperId]
      _   <- checkWallet(data.bindings)
      mapper = Mapper(id, ctx.wallet, data.name, data.format, data.extract, data.bindings)
      _ <- quill.inWallet[Any, MapperNameTaken | LookupRefErrors | MapperLimitReached, Unit](
        for {
          _     <- lockImports(ImportsQueries.MappersKind).orDie
          count <- allMappers.orDie.map(_.size)
          _     <- ZIO.fail(MapperLimitReached(Mapper.MaxMappers)).when(count >= Mapper.MaxMappers)
          _     <- usedLookups(data.bindings, lock = true)
          _     <- nameTaken(data.name)(insertMapper(mapper))
          _     <- replaceMapperLookups(ctx.wallet, id, data.bindings.lookups).orDie
        } yield ()
      )
    } yield mapper

  def update(id: MapperId, data: MapperData): WalletIO[MapperNotFound | MapperFieldInUse | MapperWriteErrors, Mapper] =
    for {
      ctx     <- ZIO.service[WalletContext]
      current <- get(id)
      _       <- checkWallet(data.bindings)
      next = current.copy(name = data.name, format = data.format, extract = data.extract, bindings = data.bindings)
      _ <- quill.inWallet[Any, MapperNotFound | MapperFieldInUse | MapperNameTaken | LookupRefErrors, Unit](
        for {
          _     <- lockImports(ImportsQueries.MappersKind).orDie
          _     <- lockImports(ImportsQueries.SourcesKind).orDie
          found <- mapperById(id).orDie.someOrFail(MapperNotFound(id))
          _     <- fieldsInUse(found, data.extract)
          _     <- usedLookups(data.bindings, lock = true)
          _     <- nameTaken(data.name)(updateMapper(next))
          _     <- replaceMapperLookups(ctx.wallet, id, data.bindings.lookups).orDie
        } yield ()
      )
    } yield next

  def delete(id: MapperId): WalletIO[MapperNotFound | MapperInUse, Unit] =
    quill.inWallet[Any, MapperNotFound | MapperInUse, Unit](
      for {
        _       <- lockImports(ImportsQueries.SourcesKind).orDie
        found   <- mapperById(id).orDie
        _       <- ZIO.fail(MapperNotFound(id)).when(found.isEmpty)
        sources <- sourcesUsingMapper(id).orDie.map(_.map(_.id))
        _       <- ZIO.fail(MapperInUse(id, sources)).when(sources.nonEmpty)
        _       <- deleteMapper(id).orDie
      } yield ()
    )

  def preview(data: MapperData, sample: String): WalletIO[MapperPreviewError, MapperPreview] =
    for {
      _      <- checkWallet(data.bindings)
      mapped <- mapPayload(data.format, data.extract, data.bindings, sample, MapperPreview.MaxRows)
    } yield MapperPreview(mapped.total, mapped.rows.map(m => PreviewRow.of(m.row, data.extract, m.outcome)))

  // The fixed accounts and fee categories and the fixed asset against the wallet; read outside the write transaction, they are logical references.
  private def checkWallet(bindings: Bindings): WalletIO[WalletRefErrors, Unit] =
    for {
      found <- refs.accounts(bindings.accounts).map(_.map(a => a.id -> a).toMap)
      _     <- ZIO.foreachDiscard(bindings.account.fixed)(checkAccount(found, _, List(AccountType.Asset, AccountType.Liability), AccountType.Asset))
      _     <- ZIO.foreachDiscard(bindings.fees)(f => checkAccount(found, f.category, List(AccountType.Expense), AccountType.Expense))
      _     <- ZIO.foreachDiscard(bindings.fixedAsset) { asset =>
        refs.enabledAssets(Set(asset)).flatMap(enabled => ZIO.fail(MapperAssetNotEnabled(asset)).unless(enabled.contains(asset)))
      }
    } yield ()

  private def checkAccount(
      found: Map[AccountId, AccountRef],
      id: AccountId,
      allowed: List[AccountType],
      expected: AccountType
  ): IO[MapperAccountNotFound | MapperAccountWrongType, Unit] =
    found.get(id).filter(a => a.isActive && !a.isSystem) match {
      case None                                   => ZIO.fail(MapperAccountNotFound(id))
      case Some(a) if !allowed.contains(a.`type`) => ZIO.fail(MapperAccountWrongType(id, expected))
      case Some(_)                                => ZIO.unit
    }

  // A field a source's dedup key reads must stay, with its type.
  private def fieldsInUse(current: Mapper, next: ExtractConfig): IO[MapperFieldInUse, Unit] =
    sourcesUsingMapper(current.id).orDie.flatMap { sources =>
      val before = current.extract.fields.map(f => f.name -> f.`type`).toMap
      val after  = next.fields.map(f => f.name -> f.`type`).toMap
      val broken = sources.flatMap(s => s.dedup.fieldNames.filter(f => before.get(f) != after.get(f)).map(_ -> s.id))
      ZIO.foreachDiscard(broken.headOption.map(_._1))(field => ZIO.fail(MapperFieldInUse(field, broken.collect { case (`field`, s) => s })))
    }

  private def nameTaken[A](name: MapperName)(io: IO[SQLException, A]): IO[MapperNameTaken, A] =
    io.catchAll(e => if (e.getSQLState == "23505") ZIO.fail(MapperNameTaken(name)) else ZIO.die(e))
}

object MappersServiceLive {
  val layer = ZLayer.fromFunction(MappersServiceLive.apply)
}
