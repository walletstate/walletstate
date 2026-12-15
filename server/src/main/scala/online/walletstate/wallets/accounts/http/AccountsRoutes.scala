package online.walletstate.wallets.accounts.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.accounts.domain.AccountView
import online.walletstate.wallets.accounts.service.AccountsService
import zio.http.*

final case class AccountsRoutes(accounts: AccountsService) extends WalletStateRoutes, AccountsEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listAccounts.implement(_ => accounts.list.map(_.map(AccountView.of))),
    createAccount.implement { body =>
      for {
        data    <- AccountsValidation.create.validate(body)
        account <- accounts.create(data)
      } yield AccountView.of(account)
    },
    updateAccount.implement { (id, body) =>
      for {
        edit    <- AccountsValidation.update.validate(body)
        account <- accounts.update(id, edit)
      } yield AccountView.of(account)
    },
    moveAccount.implement { (id, body) =>
      for {
        to      <- AccountsValidation.move.validate(body)
        account <- accounts.move(id, to)
      } yield AccountView.of(account)
    },
    retireAccount.implement(id => accounts.retire(id).map(AccountView.of)),
    reactivateAccount.implement(id => accounts.reactivate(id).map(AccountView.of))
  )
}
