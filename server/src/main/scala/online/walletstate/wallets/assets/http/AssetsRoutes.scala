package online.walletstate.wallets.assets.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.api.*
import online.walletstate.wallets.assets.service.AssetsService
import zio.http.*

final case class AssetsRoutes(assets: AssetsService) extends WalletStateRoutes, AssetsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listAssets.implement { query =>
      for {
        filter <- AssetsValidation.list.validate(query)
        page   <- assets.list(filter)
      } yield page.map(AssetView.of)
    },
    getAsset.implement(id => assets.get(id).map(AssetView.of)),
    createAsset.implement { body =>
      for {
        data  <- AssetBodyValidation.create.validate(body)
        asset <- assets.create(data)
      } yield AssetView.of(asset)
    },
    updateAsset.implement { (id, body) =>
      for {
        edit  <- AssetBodyValidation.update.validate(body)
        asset <- assets.update(id, edit)
      } yield AssetView.of(asset)
    }
  )
}
