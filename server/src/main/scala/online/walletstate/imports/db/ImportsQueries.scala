package online.walletstate.imports.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import online.walletstate.imports.domain.*
import zio.*
import zio.json.JsonCodec as ZJsonCodec
import zio.schema.Schema
import zio.schema.codec.JsonCodec

import java.sql.SQLException

trait ImportsQueries {
  val quill: WalletStateQuill
  import quill.*

  given ZJsonCodec[List[LookupEntry]] = JsonCodec.jsonCodec(Schema[List[LookupEntry]])
  given ZJsonCodec[ExtractConfig]     = JsonCodec.jsonCodec(Schema[ExtractConfig])
  given ZJsonCodec[Bindings]          = JsonCodec.jsonCodec(Schema[Bindings])

  given MappedEncoding[List[LookupEntry], JsonbValue[List[LookupEntry]]] = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[List[LookupEntry]], List[LookupEntry]] = MappedEncoding(_.value)
  given MappedEncoding[ExtractConfig, JsonbValue[ExtractConfig]]         = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[ExtractConfig], ExtractConfig]         = MappedEncoding(_.value)
  given MappedEncoding[Bindings, JsonbValue[Bindings]]                   = MappedEncoding(JsonbValue(_))
  given MappedEncoding[JsonbValue[Bindings], Bindings]                   = MappedEncoding(_.value)

  // The entity types are not named after their tables, so the table names are given here.
  protected inline def lookupRows       = quote(querySchema[Lookup]("import_lookups"))
  protected inline def mapperRows       = quote(querySchema[Mapper]("import_mappers"))
  protected inline def mapperLookupRows = quote(querySchema[MapperLookup]("import_mapper_lookups"))

  /** Serializes the writes that count a wallet's lookups or mappers until the transaction ends; the wallet comes from the transaction's setting. */
  protected def lockImports(kind: Int): IO[SQLException, Unit] =
    run(
      quote(
        sql"""SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(ImportsQueries.LockKey)},
                                 hashtext(current_setting('app.wallet_id', true) || ':' || ${lift(kind)}::int))) AS locked""".as[Query[Int]]
      )
    ).unit

  protected def allLookups: IO[SQLException, List[Lookup]] = run(lookupRows)

  protected def lookupById(id: LookupId): IO[SQLException, Option[Lookup]] = run(lookupRows.filter(_.id == lift(id))).map(_.headOption)

  protected def lookupsByIds(ids: List[LookupId]): IO[SQLException, List[Lookup]] =
    if (ids.isEmpty) ZIO.succeed(Nil) else run(lookupRows.filter(l => liftQuery(ids).contains(l.id)))

  /** Takes the row lock that refuses a concurrent delete of the lookup (shared) or of its use (exclusive) for the rest of the transaction. */
  protected def lockLookupExclusive(id: LookupId): IO[SQLException, Boolean] =
    run(quote(sql"SELECT 1 FROM import_lookups WHERE id = ${lift(id)}::bigint FOR UPDATE".as[Query[Int]])).map(_.nonEmpty)

  protected def lockLookupsShared(ids: List[LookupId]): IO[SQLException, Set[LookupId]] =
    if (ids.isEmpty) ZIO.succeed(Set.empty)
    else
      run(
        quote(
          sql"SELECT id FROM import_lookups WHERE id = ANY(${lift(ids.map(_.toLong))}::bigint[]) ORDER BY id FOR SHARE".as[Query[Long]]
        )
      ).map(_.map(LookupId.fromLong).toSet)

  protected def insertLookup(l: Lookup): IO[SQLException, Unit] = run(lookupRows.insertValue(lift(l))).unit

  protected def updateLookup(l: Lookup): IO[SQLException, Unit] =
    run(lookupRows.filter(_.id == lift(l.id)).update(_.name -> lift(l.name), _.defaultId -> lift(l.defaultId), _.entries -> lift(l.entries))).unit

  protected def deleteLookup(id: LookupId): IO[SQLException, Unit] = run(lookupRows.filter(_.id == lift(id)).delete).unit

  protected def allMappers: IO[SQLException, List[Mapper]] = run(mapperRows)

  protected def mapperById(id: MapperId): IO[SQLException, Option[Mapper]] = run(mapperRows.filter(_.id == lift(id))).map(_.headOption)

  protected def insertMapper(m: Mapper): IO[SQLException, Unit] = run(mapperRows.insertValue(lift(m))).unit

  protected def updateMapper(m: Mapper): IO[SQLException, Unit] =
    run(
      mapperRows
        .filter(_.id == lift(m.id))
        .update(_.name -> lift(m.name), _.format -> lift(m.format), _.extract -> lift(m.extract), _.bindings -> lift(m.bindings))
    ).unit

  protected def deleteMapper(id: MapperId): IO[SQLException, Unit] = run(mapperRows.filter(_.id == lift(id)).delete).unit

  /** The mappers that use the lookup. */
  protected def mappersUsing(lookup: LookupId): IO[SQLException, List[MapperId]] =
    run(mapperLookupRows.filter(_.lookupId == lift(lookup)).map(_.mapperId)).map(_.sortBy(_.toLong))

  /** Replaces the lookups the mapper uses. */
  protected def replaceMapperLookups(wallet: WalletId, mapper: MapperId, lookups: Set[LookupId]): IO[SQLException, Unit] = {
    val rows = lookups.toList.sortBy(_.toLong).map(MapperLookup(wallet, mapper, _))
    run(mapperLookupRows.filter(_.mapperId == lift(mapper)).delete) *>
      ZIO.when(rows.nonEmpty)(run(liftQuery(rows).foreach(r => mapperLookupRows.insertValue(r)))).unit
  }
}

object ImportsQueries {
  val LockKey: Int = 7350020

  val LookupsKind: Int = 1
  val MappersKind: Int = 2
  val SourcesKind: Int = 3
}
