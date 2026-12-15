package online.walletstate.wallets.management.http

import online.walletstate.auth.AuthCookies
import online.walletstate.common.context.{UserContext, WalletContext}
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.management.service.WalletsService
import online.walletstate.common.values.Zone
import online.walletstate.wallets.management.domain.ZoneList
import zio.*
import zio.http.*

final case class WalletsRoutes(wallets: WalletsService) extends WalletStateRoutes, WalletsEndpoints {

  override val userRoutes: Routes[UserContext, Response] = Routes(
    list.implement(_ => wallets.list),
    create.implement { (body, proto) =>
      for {
        data     <- WalletsValidation.create.validate(body)
        entered  <- wallets.create(data)
        response <- AuthCookies.withCookie(proto)(entered.wallet, entered.token)
      } yield response
    },
    zones.implement(_ => ZIO.succeed(ZoneList(Zone.all, Zone.links))),
    enter.implement { (id, proto) =>
      for {
        entered  <- wallets.enter(id)
        response <- AuthCookies.withCookie(proto)(entered.wallet, entered.token)
      } yield response
    }
  )

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    current.implement(_ => wallets.current),
    update.implement { body =>
      for {
        data   <- WalletsValidation.update.validate(body)
        wallet <- wallets.update(data)
      } yield wallet
    }
  )
}
