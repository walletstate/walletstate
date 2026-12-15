package online.walletstate.admin.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.icons.api.*
import zio.http.*

final case class AdminIconsRoutes(icons: GlobalIcons) extends WalletStateRoutes, AdminIconsEndpoints {

  override val adminRoutes: Routes[UserContext, Response] = Routes(
    listGlobalIcons.implement(_ => icons.list),
    uploadGlobalIcon.implement { body =>
      for {
        data     <- IconBodyValidation.upload.validate(body)
        uploaded <- icons.upload(data)
      } yield uploaded
    },
    editGlobalIcon.implement { (id, body) =>
      for {
        data <- IconBodyValidation.edit.validate(body)
        icon <- icons.edit(id, data)
      } yield icon
    },
    getGlobalIconContent.implement(id => icons.content(id))
  )
}
