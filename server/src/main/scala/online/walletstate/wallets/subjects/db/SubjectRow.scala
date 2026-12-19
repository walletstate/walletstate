package online.walletstate.wallets.subjects.db

import online.walletstate.wallets.api.SubjectId
import online.walletstate.common.ids.WalletId
import online.walletstate.common.values.Tags
import online.walletstate.icons.api.IconId

import online.walletstate.wallets.api.{AccountId, AssetId, AssetType, FolderId}
import online.walletstate.wallets.folders.domain.Positioned
import online.walletstate.wallets.subjects.domain.*

/** The subject column of `deposit_terms`, which tells that a subject is a deposit. */
final case class DepositSubjectRow(walletId: WalletId, subjectId: SubjectId)

/** A subject with holding settings and the type of the asset it holds. */
final case class HoldingLink(subjectId: SubjectId, assetType: AssetType)

/** The `subjects` row: the link is stored as two nullable columns, so both keep a foreign key. */
final case class SubjectRow(
    walletId: WalletId,
    id: SubjectId,
    folderId: Option[FolderId],
    name: SubjectName,
    linkAssetId: Option[AssetId],
    linkAccountId: Option[AccountId],
    iconId: Option[IconId],
    tags: Tags,
    idx: Int,
    isActive: Boolean
) {
  def toSubject(kind: SubjectKind): Subject = Subject(
    id,
    walletId,
    folderId,
    name,
    linkAssetId.map(SubjectLink.AssetLink(_)).orElse(linkAccountId.map(SubjectLink.AccountLink(_))),
    iconId,
    kind,
    tags,
    idx,
    isActive
  )
}

object SubjectRow {
  def of(s: Subject): SubjectRow = SubjectRow(
    s.walletId,
    s.id,
    s.folderId,
    s.name,
    s.link.collect { case SubjectLink.AssetLink(a) => a },
    s.link.collect { case SubjectLink.AccountLink(a) => a },
    s.iconId,
    s.tags,
    s.idx,
    s.isActive
  )

  given Positioned[SubjectRow] = new Positioned[SubjectRow] {
    type Id = SubjectId
    def id(s: SubjectRow): SubjectId                 = s.id
    def withIdx(s: SubjectRow, idx: Int): SubjectRow = s.copy(idx = idx)
  }
}

/** The columns of `holding_settings` that link a subject to its asset. */
final case class HoldingSettingsRef(subjectId: SubjectId, assetId: AssetId)
