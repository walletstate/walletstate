package online.walletstate.wallets.subjects.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.{IdCompanion, WalletId}
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, Tag, Tags, ValueCompanion}
import online.walletstate.icons.api.IconId

import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.folders.domain.FolderId
import zio.schema.annotation.{caseName, discriminatorName}
import zio.schema.{DeriveSchema, Schema}
opaque type SubjectId = Long
object SubjectId extends IdCompanion[SubjectId]

/**
 * `Deposit` while the subject has deposit terms, `Bond`, `Fund` or `Stock` while it has holding settings on an asset of that type; derived, never
 * stored.
 */
enum SubjectKind {
  case General, Deposit, Bond, Fund, Stock
}

object SubjectKind extends EnumCompanion[SubjectKind] {
  given Schema[SubjectKind] = DeriveSchema.gen[SubjectKind]
}

opaque type SubjectName = String

object SubjectName extends ValueCompanion[String, SubjectName](Constraint.text(maxLength = 64)) {
  given Example[SubjectName] = Example.of("Квартира на Подолі")
}

/** What a subject is tied to, discriminated by `type`. */
@discriminatorName("type")
sealed trait SubjectLink

object SubjectLink {
  @caseName("Asset") final case class AssetLink(asset: AssetId)         extends SubjectLink
  @caseName("Account") final case class AccountLink(account: AccountId) extends SubjectLink

  given Schema[SubjectLink] = DeriveSchema.gen[SubjectLink]
}

/** `walletId` is internal and never leaves the server; `idx` is the position among the subjects of the same folder, kept by the server. */
final case class Subject(
    id: SubjectId,
    walletId: WalletId,
    folderId: Option[FolderId],
    name: SubjectName,
    link: Option[SubjectLink],
    iconId: Option[IconId],
    kind: SubjectKind,
    tags: Tags,
    idx: Int,
    isActive: Boolean
)

final case class SubjectView(
    id: SubjectId,
    folder: Option[FolderId],
    name: SubjectName,
    link: Option[SubjectLink],
    icon: Option[IconId],
    kind: SubjectKind,
    tags: List[Tag],
    idx: Int,
    isActive: Boolean
)

object SubjectView {
  import Tags.toList

  def of(s: Subject): SubjectView = SubjectView(s.id, s.folderId, s.name, s.link, s.iconId, s.kind, s.tags.toList, s.idx, s.isActive)

  given Schema[SubjectView] = DeriveSchema.gen[SubjectView]
}

/** A create body that passed validation. */
final case class NewSubject(folder: Option[FolderId], name: SubjectName, link: Option[SubjectLink], icon: Option[IconId], tags: Tags)

/** An update body that passed validation; the folder changes only by moving. */
final case class SubjectEdit(name: SubjectName, link: Option[SubjectLink], icon: Option[IconId], tags: Tags)

final case class SubjectMove(folder: Option[FolderId], index: Int)

object SubjectOrder {
  val MaxSubjects: Int = 1000

  /** The list order: top level before folders, then `idx`. */
  def listing(subjects: List[Subject]): List[Subject] =
    subjects.sortBy(s => (s.folderId.map(_.toLong).getOrElse(-1L), s.idx, s.id.toLong))
}
