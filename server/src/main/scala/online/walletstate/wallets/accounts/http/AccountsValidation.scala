package online.walletstate.wallets.accounts.http

import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.common.values.{TagInput, Tags}
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.accounts.domain.*
import online.walletstate.wallets.api.{AccountName, AccountType, AssetId}
import online.walletstate.wallets.folders.domain.FolderId
import zio.prelude.Validation
object AccountsValidation {

  val MaxSupportedAssets: Int = 50

  private final case class Content(name: AccountName, assets: List[AssetId], icon: Option[IconId], tags: Tags)

  private def passThrough[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  private def content[In](
      name: In => String,
      assets: In => List[AssetId],
      icon: In => Option[String],
      tags: In => List[TagInput]
  ): Validator[In, Content] =
    Validator(
      Validator.field("name", name, AccountName.constraint),
      Validator(
        Validator.field("supportedAssets", assets, Constraint.size[AssetId](maxLength = MaxSupportedAssets)),
        Validator.unique("supportedAssets", assets, identity[AssetId])
      )((list, _) => list),
      Validator.field("icon", icon, Constraint.optional(IconId.constraint)),
      Tags.validator(tags)
    )(Content.apply)

  val create: Validator[CreateAccountBody, NewAccount] =
    Validator(
      Validator.field("type", (b: CreateAccountBody) => b.`type`, AccountType.constraint),
      passThrough[CreateAccountBody, Option[FolderId]](_.folder),
      content[CreateAccountBody](_.name, _.supportedAssets, _.icon, _.tags)
    )((tpe, folder, c) => NewAccount(tpe, folder, c.name, c.assets, c.icon, c.tags))

  val update: Validator[UpdateAccountBody, AccountEdit] =
    Validator(
      passThrough[UpdateAccountBody, Option[FolderId]](_.folder),
      content[UpdateAccountBody](_.name, _.supportedAssets, _.icon, _.tags)
    )((folder, c) => AccountEdit(folder, c.name, c.assets, c.icon, c.tags))

  val move: Validator[MoveAccountBody, AccountMove] =
    Validator(
      Validator.field("index", (b: MoveAccountBody) => b.index, Constraint.range(0, Int.MaxValue)),
      passThrough[MoveAccountBody, Option[FolderId]](_.folder)
    )((index, folder) => AccountMove(folder, index))
}
