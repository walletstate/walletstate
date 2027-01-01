package online.walletstate.imports.service

import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.SqlErrors.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.common.time.WalletStateClock
import online.walletstate.imports.db.{ImportsQueries, IngestQueries}
import online.walletstate.imports.domain.*
import zio.*

import java.sql.SQLException
import java.util.Locale

type SourceWriteErrors = SourceNameTaken | SourceMapperNotFound | SourceDedupFieldInvalid

trait SourcesService {

  /** The wallet's sources by name. */
  def list: WalletIO[Nothing, List[SourceInfo]]
  def get(id: SourceId): WalletIO[SourceNotFound, SourceInfo]
  def create(data: NewSource): WalletIO[SourceWriteErrors | SourceLimitReached, SourceInfo]
  def update(id: SourceId, data: SourceData): WalletIO[SourceNotFound | SourceWriteErrors, SourceInfo]
  def delete(id: SourceId): WalletIO[SourceNotFound | SourceHasEntries, Unit]

  /** Replaces the webhook secret; the old one matches nothing from then on. */
  def rotateSecret(id: SourceId): WalletIO[SourceNotFound, SourceInfo]
}

final case class SourcesServiceLive(quill: WalletStateQuill, ids: IdGenerator) extends SourcesService, IngestQueries, ImportsQueries {

  def list: WalletIO[Nothing, List[SourceInfo]] =
    quill.inWallet(allSources.flatMap(infos)).orDie.map(_.sortBy(i => SourceName.value(i.source.name).toLowerCase(Locale.ROOT)))

  def get(id: SourceId): WalletIO[SourceNotFound, SourceInfo] = quill.inWallet(info(id))

  def create(data: NewSource): WalletIO[SourceWriteErrors | SourceLimitReached, SourceInfo] =
    for {
      ctx  <- ZIO.service[WalletContext]
      id   <- ids.next[SourceId]
      now  <- WalletStateClock.now
      info <- withSecret { secret =>
        val source = Source(
          id,
          ctx.wallet,
          data.kind,
          data.data.name,
          data.data.mapper,
          data.data.dedup,
          data.data.commitMode,
          data.data.isActive,
          Some(secret),
          ctx.user,
          now
        )
        quill.inWallet[Any, SourceWriteErrors | SourceLimitReached, SourceInfo](
          for {
            _     <- lockImports(ImportsQueries.SourcesKind).orDie
            count <- allSources.orDie.map(_.size)
            _     <- ZIO.fail(SourceLimitReached(Source.MaxSources)).when(count >= Source.MaxSources)
            _     <- checkMapper(data.data)
            _     <- writing(data.data)(insertSource(source))
          } yield SourceInfo(source, Nil, None)
        )
      }
    } yield info

  def update(id: SourceId, data: SourceData): WalletIO[SourceNotFound | SourceWriteErrors, SourceInfo] =
    for {
      ctx  <- ZIO.service[WalletContext]
      now  <- WalletStateClock.now
      info <- quill.inWallet[Any, SourceNotFound | SourceWriteErrors, SourceInfo](
        for {
          _       <- lockImports(ImportsQueries.SourcesKind).orDie
          current <- sourceById(id).orDie.someOrFail(SourceNotFound(id))
          _       <- checkMapper(data)
          next = current.copy(
            name = data.name,
            mapperId = data.mapper,
            dedup = data.dedup,
            commitMode = data.commitMode,
            isActive = data.isActive,
            updatedBy = ctx.user,
            updatedAt = now
          )
          _    <- writing(data)(updateSource(next))
          info <- infoOf(next)
        } yield info
      )
    } yield info

  def delete(id: SourceId): WalletIO[SourceNotFound | SourceHasEntries, Unit] =
    quill.inWallet[Any, SourceNotFound | SourceHasEntries, Unit](
      for {
        _       <- lockImports(ImportsQueries.SourcesKind).orDie
        _       <- lockSource(id).orDie.filterOrFail(identity)(SourceNotFound(id))
        entries <- hasEntries(id).orDie
        _       <- ZIO.fail(SourceHasEntries(id)).when(entries)
        _       <- deleteSource(id).orDie
      } yield ()
    )

  def rotateSecret(id: SourceId): WalletIO[SourceNotFound, SourceInfo] =
    withSecret { secret =>
      quill.inWallet[Any, SourceNotFound, SourceInfo](
        for {
          current <- sourceById(id).orDie.someOrFail(SourceNotFound(id))
          _       <- updateSecret(id, secret).catchAll(secretClash).orDie
          info    <- infoOf(current.copy(secret = Some(secret)))
        } yield info
      )
    }

  private def info(id: SourceId): IO[SourceNotFound, SourceInfo] =
    for {
      source <- sourceById(id).orDie.someOrFail(SourceNotFound(id))
      info   <- infoOf(source)
    } yield info

  private def infoOf(source: Source): UIO[SourceInfo] = infos(List(source)).orDie.map(_.head)

  private def infos(sources: List[Source]): IO[SQLException, List[SourceInfo]] =
    for {
      counts <- sourceStatusCounts(sources.map(_.id))
      last   <- lastDeliveries(sources.map(_.id))
    } yield sources.map(s => SourceInfo(s, counts.getOrElse(s.id, Nil), last.get(s.id)))

  // The mapper must be the wallet's, and every field of the dedup key one the mapper reads: text or number for a single field.
  private def checkMapper(data: SourceData): IO[SourceMapperNotFound | SourceDedupFieldInvalid, Unit] =
    for {
      mapper <- mapperById(data.mapper).orDie.someOrFail(SourceMapperNotFound(data.mapper))
      types   = mapper.extract.fields.map(f => f.name -> f.`type`).toMap
      invalid = data.dedup match {
        case DedupKey.FieldKey(f) => Option.unless(types.get(f).exists(_ != FieldType.DateTime))(f)
        case other                => other.fieldNames.find(!types.contains(_))
      }
      _ <- ZIO.foreachDiscard(invalid)(f => ZIO.fail(SourceDedupFieldInvalid(f)))
    } yield ()

  // Translates what a source write can run into: a taken name, a mapper deleted meanwhile, a secret that clashes.
  private def writing[A](data: SourceData)(io: IO[SQLException, A]): IO[SourceNameTaken | SourceMapperNotFound, A] =
    io.catchAll {
      case e if e.isUniqueViolation && e.getMessage.contains("import_sources_secret") => ZIO.die(SourcesServiceLive.SecretClash)
      case e if e.isUniqueViolation                                                   => ZIO.fail(SourceNameTaken(data.name))
      case e if e.isForeignKeyViolation                                               => ZIO.fail(SourceMapperNotFound(data.mapper))
      case e                                                                          => ZIO.die(e)
    }

  private def secretClash(e: SQLException): IO[SQLException, Nothing] =
    if (e.isUniqueViolation) ZIO.die(SourcesServiceLive.SecretClash) else ZIO.fail(e)

  // A secret that already exists is practically impossible; it is generated again once.
  private def withSecret[R, E, A](use: WebhookSecret => ZIO[R, E, A]): ZIO[R, E, A] =
    WebhookSecret.generate.flatMap(use).catchSomeDefect { case SourcesServiceLive.SecretClash => WebhookSecret.generate.flatMap(use) }
}

object SourcesServiceLive {
  val layer = ZLayer.fromFunction(SourcesServiceLive.apply)

  private[service] object SecretClash extends RuntimeException("The generated webhook secret is taken", null, false, false)
}
