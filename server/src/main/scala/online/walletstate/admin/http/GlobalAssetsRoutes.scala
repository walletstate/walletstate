package online.walletstate.admin.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.*
import zio.http.*

final case class GlobalAssetsRoutes(globalAssets: GlobalAssets) extends WalletStateRoutes, GlobalAssetsEndpoints {

  override val adminRoutes: Routes[UserContext, Response] = Routes(
    listGlobalAssets.implement { query =>
      for {
        filter <- AssetBodyValidation.listGlobal.validate(query)
        page   <- globalAssets.list(filter)
      } yield page.map(AssetView.of)
    },
    createGlobalAsset.implement { body =>
      for {
        data  <- AssetBodyValidation.create.validate(body)
        asset <- globalAssets.create(data)
      } yield AssetView.of(asset)
    },
    updateGlobalAsset.implement { (id, body) =>
      for {
        edit  <- AssetBodyValidation.update.validate(body)
        asset <- globalAssets.update(id, edit)
      } yield AssetView.of(asset)
    }
  )
}
