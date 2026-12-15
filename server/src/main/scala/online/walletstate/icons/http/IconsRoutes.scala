package online.walletstate.icons.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.icons.api.IconBodyValidation
import online.walletstate.icons.service.IconsService
import zio.http.*

final case class IconsRoutes(icons: IconsService) extends WalletStateRoutes, IconsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    uploadIcon.implement { body =>
      for {
        data     <- IconBodyValidation.upload.validate(body)
        uploaded <- icons.upload(data)
      } yield uploaded
    },
    editIcon.implement { (id, body) =>
      for {
        data <- IconBodyValidation.edit.validate(body)
        icon <- icons.edit(id, data)
      } yield icon
    },
    listIcons.implement(_ => icons.list),
    getIconContent.implement(id => icons.content(id))
  )
}
