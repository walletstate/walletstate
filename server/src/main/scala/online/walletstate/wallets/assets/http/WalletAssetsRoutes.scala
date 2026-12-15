package online.walletstate.wallets.assets.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.assets.service.WalletAssetsService
import zio.http.*

final case class WalletAssetsRoutes(walletAssets: WalletAssetsService) extends WalletStateRoutes, WalletAssetsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listWalletAssets.implement(_ => walletAssets.list),
    enableAsset.implement(body => walletAssets.enable(body.asset)),
    updateWalletAsset.implement { (id, body) =>
      for {
        edit <- WalletAssetsValidation.update.validate(body)
        view <- walletAssets.update(id, edit)
      } yield view
    },
    moveWalletAsset.implement { (id, body) =>
      for {
        to   <- WalletAssetsValidation.move.validate(body)
        view <- walletAssets.move(id, to)
      } yield view
    },
    disableAsset.implement(id => walletAssets.disable(id))
  )
}
