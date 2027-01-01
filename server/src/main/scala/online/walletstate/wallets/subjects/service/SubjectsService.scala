package online.walletstate.wallets.subjects.service

import online.walletstate.wallets.api.SubjectId
import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.SqlErrors.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.IdGenerator
import online.walletstate.icons.api.{IconNotFound, Icons}
import online.walletstate.wallets.accounts.domain.AccountOrder.folderKind
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.{AssetType, FolderId}
import online.walletstate.wallets.assets.service.WalletAssetsService
import online.walletstate.wallets.folders.domain.{FolderKind, Positions}
import online.walletstate.wallets.folders.service.FoldersService
import online.walletstate.wallets.management.service.WalletZones
import online.walletstate.wallets.subjects.db.{ReportFilter, SubjectReport, SubjectRow, SubjectsQueries}
import online.walletstate.wallets.subjects.domain.*
import zio.*

trait SubjectsService {
  def list: WalletIO[Nothing, List[Subject]]
  def create(
      data: NewSubject
  ): WalletIO[SubjectFolderNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLimitReached | IconNotFound, Subject]
  def update(
      id: SubjectId,
      edit: SubjectEdit
  ): WalletIO[SubjectNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLinkLocked | IconNotFound, Subject]
  def move(id: SubjectId, to: SubjectMove): WalletIO[SubjectNotFound | SubjectFolderNotFound, Subject]
  def retire(id: SubjectId): WalletIO[SubjectNotFound, Subject]
  def reactivate(id: SubjectId): WalletIO[SubjectNotFound, Subject]
  def report(id: SubjectId, filter: ReportFilter): WalletIO[SubjectNotFound, SubjectReport]

  /** The subjects of the current wallet among `ids`. Opens no transaction: it must run inside the caller's wallet transaction. */
  def subjectsInTransaction(ids: List[SubjectId]): UIO[List[Subject]]

  /** Opens no transaction: it must run inside the caller's wallet transaction. */
  def subjectInTransaction(id: SubjectId): IO[SubjectNotFound, Subject]

  /** The subjects of the current wallet, retired included, in any of the folders. Opens no transaction: it must run inside the caller's. */
  def inFoldersInTransaction(folders: Set[FolderId]): UIO[Set[SubjectId]]
}

final case class SubjectsServiceLive(
    quill: WalletStateQuill,
    ids: IdGenerator,
    folders: FoldersService,
    walletAssets: WalletAssetsService,
    accounts: AccountsService,
    icons: Icons,
    zones: WalletZones
) extends SubjectsService,
      SubjectsQueries {

  def list: WalletIO[Nothing, List[Subject]] =
    quill.inWallet(allSubjectRows <*> depositSubjectIds <*> holdingLinks).orDie.map((rows, deposits, holdings) =>
      SubjectOrder.listing(rows.map(r => r.toSubject(kindIn(deposits, holdings, r))))
    )

  def create(
      data: NewSubject
  ): WalletIO[SubjectFolderNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLimitReached | IconNotFound, Subject] =
    for {
      _       <- icons.requireVisible(data.icon.toSet)
      ctx     <- ZIO.service[WalletContext]
      id      <- ids.next[SubjectId]
      subject <- quill.inWallet[Any, SubjectFolderNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLimitReached, Subject] {
        for {
          _    <- folders.lockTreeInTransaction(FolderKind.Subjects)
          rows <- allSubjectRows.orDie
          _    <- checkFolder(data.folder)
          _    <- ZIO.fail(SubjectLimitReached(SubjectOrder.MaxSubjects)).when(rows.size >= SubjectOrder.MaxSubjects)
          _    <- checkLink(data.link)
          row = SubjectRow.of(Subject(
            id,
            ctx.wallet,
            data.folder,
            data.name,
            data.link,
            data.icon,
            SubjectKind.General,
            data.tags,
            rows.count(_.folderId == data.folder),
            isActive = true
          ))
          _ <- insertSubjectRow(row).failOnDuplicate(SubjectNameTaken(data.name))
        } yield row.toSubject(SubjectKind.General)
      }
    } yield subject

  def update(
      id: SubjectId,
      edit: SubjectEdit
  ): WalletIO[SubjectNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLinkLocked | IconNotFound, Subject] =
    icons.requireVisible(edit.icon.toSet) *>
      quill.inWallet[WalletContext, SubjectNotFound | SubjectLinkNotFound | SubjectNameTaken | SubjectLinkLocked, Subject](
        for {
          row     <- lockedRow(id)
          kind    <- kindOf(row)
          holding <- holdingTypeOf(id).orDie
          _       <- ZIO.fail(SubjectLinkLocked(id)).when((kind == SubjectKind.Deposit || holding.isDefined) && edit.link != row.toSubject(kind).link)
          _       <- checkLink(edit.link).when(edit.link != row.toSubject(kind).link)
          placed = SubjectRow.of(row.toSubject(kind).copy(name = edit.name, link = edit.link, iconId = edit.icon, tags = edit.tags))
          _ <- updateSubjectRow(placed).failOnDuplicate(SubjectNameTaken(edit.name))
        } yield placed.toSubject(kind)
      )

  def move(id: SubjectId, to: SubjectMove): WalletIO[SubjectNotFound | SubjectFolderNotFound, Subject] =
    quill.inWallet(
      for {
        row  <- lockedRow(id)
        _    <- checkFolder(to.folder)
        rows <- allSubjectRows.orDie
        target = rows.filter(_.folderId == to.folder).sortBy(byPosition)
        placed = Positions.placeAt(target, row.copy(folderId = to.folder), to.index)
        left   = if (row.folderId == to.folder) Nil else departing(rows, row)
        before = rows.map(r => r.id -> r).toMap
        _ <- ZIO.foreachDiscard((left ++ placed).filter(r => before.get(r.id).exists(b => b.folderId != r.folderId || b.idx != r.idx)))(
          placeSubjectRow(_).orDie
        )
        moved <- ZIO.fromOption(placed.find(_.id == id)).orElseFail(SubjectNotFound(id))
        kind  <- kindOf(moved)
      } yield moved.toSubject(kind)
    )

  def retire(id: SubjectId): WalletIO[SubjectNotFound, Subject] =
    quill.inWallet(
      for {
        row  <- rowOf(id)
        _    <- setSubjectActive(id, false).orDie.when(row.isActive)
        kind <- kindOf(row)
      } yield row.copy(isActive = false).toSubject(kind)
    )

  def reactivate(id: SubjectId): WalletIO[SubjectNotFound, Subject] =
    quill.inWallet(
      for {
        row  <- rowOf(id)
        _    <- setSubjectActive(id, true).orDie.unless(row.isActive)
        kind <- kindOf(row)
      } yield row.copy(isActive = true).toSubject(kind)
    )

  def report(id: SubjectId, filter: ReportFilter): WalletIO[SubjectNotFound, SubjectReport] =
    quill.inWallet(rowOf(id) *> zones.inTransaction.flatMap(reportRows(id, filter, _).orDie)).map(SubjectReport.apply)

  def inFoldersInTransaction(folders: Set[FolderId]): UIO[Set[SubjectId]] = subjectIdsInFolders(folders).orDie.map(_.toSet)

  def subjectInTransaction(id: SubjectId): IO[SubjectNotFound, Subject] =
    subjectsInTransaction(List(id)).map(_.headOption).someOrFail(SubjectNotFound(id))

  def subjectsInTransaction(ids: List[SubjectId]): UIO[List[Subject]] =
    (subjectRowsByIds(ids) <*> depositSubjectIdsAmong(ids) <*> holdingLinks).orDie.map((rows, deposits, holdings) =>
      rows.map(r => r.toSubject(kindIn(deposits, holdings, r)))
    )

  private def kindIn(deposits: Set[SubjectId], holdings: Map[SubjectId, AssetType], row: SubjectRow): SubjectKind =
    if (deposits.contains(row.id)) SubjectKind.Deposit else holdingKind(holdings.get(row.id))

  private def holdingKind(held: Option[AssetType]): SubjectKind =
    held match {
      case Some(AssetType.Bond)  => SubjectKind.Bond
      case Some(AssetType.Fund)  => SubjectKind.Fund
      case Some(AssetType.Stock) => SubjectKind.Stock
      case _                     => SubjectKind.General
    }

  private def kindOf(row: SubjectRow): UIO[SubjectKind] = (hasDepositTerms(row.id) <*> holdingTypeOf(row.id)).orDie.map((deposit, held) =>
    if (deposit) SubjectKind.Deposit else holdingKind(held)
  )

  private def byPosition(r: SubjectRow): (Int, Long) = (r.idx, r.id.toLong)

  // The subjects left in the folder `row` departs from, renumbered.
  private def departing(rows: List[SubjectRow], row: SubjectRow): List[SubjectRow] =
    Positions.renumber(rows.filter(r => r.folderId == row.folderId && r.id != row.id).sortBy(byPosition))

  private def rowOf(id: SubjectId): IO[SubjectNotFound, SubjectRow] = subjectRowById(id).orDie.someOrFail(SubjectNotFound(id))

  private def lockedRow(id: SubjectId): IO[SubjectNotFound, SubjectRow] = folders.lockTreeInTransaction(FolderKind.Subjects) *> rowOf(id)

  private def checkFolder(folder: Option[FolderId]): IO[SubjectFolderNotFound, Unit] =
    ZIO.foreachDiscard(folder)(f =>
      folders.kindInTransaction(f).flatMap(kind => ZIO.fail(SubjectFolderNotFound(f)).unless(kind.contains(FolderKind.Subjects)))
    )

  private def checkLink(link: Option[SubjectLink]): IO[SubjectLinkNotFound, Unit] =
    link match {
      case None                               => ZIO.unit
      case Some(SubjectLink.AssetLink(asset)) =>
        walletAssets.enabledInTransaction(List(asset)).flatMap(found =>
          ZIO.fail(SubjectLinkNotFound("link.asset")).unless(found.contains(asset)).unit
        )
      case Some(SubjectLink.AccountLink(account)) =>
        accounts
          .accountsInTransaction(List(account))
          .flatMap(found =>
            ZIO.fail(SubjectLinkNotFound("link.account")).unless(found.exists(a =>
              a.isActive && !a.isSystem && a.`type`.folderKind == FolderKind.Accounts
            )).unit
          )
    }
}

object SubjectsServiceLive {
  val layer = ZLayer.fromFunction(SubjectsServiceLive.apply)
}
