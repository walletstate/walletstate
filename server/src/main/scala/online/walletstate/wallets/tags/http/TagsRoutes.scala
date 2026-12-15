package online.walletstate.wallets.tags.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.tags.service.TagsService
import zio.http.*

final case class TagsRoutes(tags: TagsService) extends WalletStateRoutes, TagsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listTags.implement { query =>
      for {
        kind   <- TagsValidation.list.validate(query)
        result <- tags.list(kind)
      } yield result
    }
  )
}
