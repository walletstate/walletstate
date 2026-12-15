package online.walletstate.wallets.tags.http

import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.wallets.tags.domain.TagKind

object TagsValidation {

  val list: Validator[TagsQuery, Option[TagKind]] =
    Validator(Validator.field("entity", (q: TagsQuery) => q.entity, Constraint.optional(TagKind.constraint)))(identity)
}
