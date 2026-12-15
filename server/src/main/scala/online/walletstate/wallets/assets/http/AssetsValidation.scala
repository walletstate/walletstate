package online.walletstate.wallets.assets.http

import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.wallets.api.*
import online.walletstate.wallets.api.AssetBodyValidation.withRetired

object AssetsValidation {

  val list: Validator[AssetQuery, AssetFilter] =
    Validator(
      Validator.field("q", (in: AssetQuery) => AssetBodyValidation.search(in.q), Constraint.optional(Constraint.text(maxLength = 128))),
      Validator.eachValue("type", (in: AssetQuery) => in.`type`, AssetType.constraint),
      Validator.field("scope", (in: AssetQuery) => in.scope, Constraint.optional(AssetScope.constraint)),
      AssetBodyValidation.paging[AssetQuery](_.limit, _.cursor)
    ) { case (q, types, scope, page) => AssetFilter(q, types, scope, includeRetired = false, page) }
      .withRetired(_.includeRetired, default = false)
}
