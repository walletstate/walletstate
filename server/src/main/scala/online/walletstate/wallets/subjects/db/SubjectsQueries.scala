package online.walletstate.wallets.subjects.db

import online.walletstate.wallets.api.SubjectId
import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.values.Zone
import online.walletstate.wallets.api.{Asset, AssetType, FolderId}
import online.walletstate.wallets.subjects.domain.*
import zio.*

import java.sql.SQLException

trait SubjectsQueries {
  val quill: WalletStateQuill
  import quill.*

  // The row type is not named after its table, so the one table name is given here.
  protected inline def subjectRows     = quote(querySchema[SubjectRow]("subjects"))
  protected inline def depositSubjects = quote(querySchema[DepositSubjectRow]("deposit_terms"))
  private inline def holdingRefs       = quote(querySchema[HoldingSettingsRef]("holding_settings"))

  protected def insertSubjectRow(r: SubjectRow): IO[SQLException, Unit] = run(subjectRows.insertValue(lift(r))).unit

  protected def subjectRowById(id: SubjectId): IO[SQLException, Option[SubjectRow]] =
    run(subjectRows.filter(_.id == lift(id))).map(_.headOption)

  /** Every subject RLS shows, retired included, in no particular order. */
  protected def allSubjectRows: IO[SQLException, List[SubjectRow]] = run(subjectRows)

  protected def subjectRowsByIds(ids: List[SubjectId]): IO[SQLException, List[SubjectRow]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else run(subjectRows.filter(s => liftQuery(ids).contains(s.id)))

  /** The subjects, retired included, in any of the folders. */
  protected def subjectIdsInFolders(folders: Set[FolderId]): IO[SQLException, List[SubjectId]] =
    run(subjectRows.filter(s => s.folderId.anyOf(lift(folders.toList.map(_.toLong)))).map(_.id))

  protected def updateSubjectRow(r: SubjectRow): IO[SQLException, Unit] =
    run(
      subjectRows
        .filter(_.id == lift(r.id))
        .update(
          _.folderId      -> lift(r.folderId),
          _.name          -> lift(r.name),
          _.linkAssetId   -> lift(r.linkAssetId),
          _.linkAccountId -> lift(r.linkAccountId),
          _.iconId        -> lift(r.iconId),
          _.tags          -> lift(r.tags),
          _.idx           -> lift(r.idx)
        )
    ).unit

  protected def placeSubjectRow(r: SubjectRow): IO[SQLException, Unit] =
    run(subjectRows.filter(_.id == lift(r.id)).update(_.folderId -> lift(r.folderId), _.idx -> lift(r.idx))).unit

  protected def setSubjectActive(id: SubjectId, active: Boolean): IO[SQLException, Unit] =
    run(subjectRows.filter(_.id == lift(id)).update(_.isActive -> lift(active))).unit

  protected def hasDepositTerms(id: SubjectId): IO[SQLException, Boolean] =
    run(depositSubjects.filter(_.subjectId == lift(id)).map(_.subjectId).take(1)).map(_.nonEmpty)

  /** The subjects that have deposit terms. */
  protected def depositSubjectIds: IO[SQLException, Set[SubjectId]] =
    run(depositSubjects.map(_.subjectId)).map(_.toSet)

  /** Those of `ids` that have deposit terms. */
  protected def depositSubjectIdsAmong(ids: List[SubjectId]): IO[SQLException, Set[SubjectId]] =
    if (ids.isEmpty) ZIO.succeed(Set.empty)
    else run(depositSubjects.filter(d => liftQuery(ids).contains(d.subjectId)).map(_.subjectId)).map(_.toSet)

  /** The subjects that have holding settings, with the type of the asset held. */
  protected def holdingLinks: IO[SQLException, Map[SubjectId, AssetType]] =
    run(holdingRefs.join(query[Asset]).on((h, a) => a.id == h.assetId).map((h, a) => HoldingLink(h.subjectId, a.`type`)))
      .map(_.map(l => l.subjectId -> l.assetType).toMap)

  /** The type of the asset the subject holds, when it has holding settings. */
  protected def holdingTypeOf(id: SubjectId): IO[SQLException, Option[AssetType]] =
    run(holdingRefs.filter(_.subjectId == lift(id)).join(query[Asset]).on((h, a) => a.id == h.assetId).map((_, a) => a.`type`)).map(_.headOption)

  /** Sums of the subject's current postings per local period, account and asset, zero sums left out. */
  protected def reportRows(subject: SubjectId, filter: ReportFilter, zone: Zone): IO[SQLException, List[ReportRow]] =
    run(
      quote(
        sql"""SELECT date_trunc(${lift(filter.period.unit)}, p.datetime AT TIME ZONE ${lift(zone.value)}::text)::date AS period,
                     p.account_id AS account, p.asset_id AS asset, sum(p.amount) AS amount
              FROM postings p
              WHERE p.subject_id = ${lift(subject)}::bigint
                AND (${lift(filter.from)}::date IS NULL OR (p.datetime AT TIME ZONE ${lift(zone.value)}::text)::date >= ${lift(filter.from)}::date)
                AND (${lift(filter.to)}::date IS NULL OR (p.datetime AT TIME ZONE ${lift(zone.value)}::text)::date <= ${lift(filter.to)}::date)
              GROUP BY 1, 2, 3
              HAVING sum(p.amount) <> 0
              ORDER BY 1, 2, 3""".as[Query[ReportRow]]
      )
    )
}
