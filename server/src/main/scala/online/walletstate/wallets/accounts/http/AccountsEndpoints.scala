package online.walletstate.wallets.accounts.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.icons.api.IconNotFound
import online.walletstate.wallets.accounts.domain.*
import zio.http.*
import zio.http.endpoint.Endpoint
import online.walletstate.wallets.api.AccountId

trait AccountsEndpoints extends WalletStateEndpoints {
  private val Tag = "Accounts"

  val listAccounts =
    Endpoint(RoutePattern.GET / "api" / "accounts")
      .walletStateEndpoint(Tag)
      .summary("List the wallet's accounts")
      .description(
        "Returns every account of the wallet: asset, liability and equity accounts and the Income and Expense categories (also system accounts such as Unsorted), each with its id, type, folder and supported assets. Account ids used by entries and reports come from here."
      )
      .out[List[AccountView]]

  val createAccount =
    Endpoint(RoutePattern.POST / "api" / "accounts")
      .walletStateEndpoint(Tag)
      .summary("Create an account")
      .description(
        "Creates an account or a category of the given type in a folder of the right kind; the name must be unique among its siblings. Use listFolders to find the folder id."
      )
      .in[CreateAccountBody]
      .out[AccountView](Status.Created)
      .errors[AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | AccountLimitReached | IconNotFound]
      .validates(AccountsValidation.create)

  val updateAccount =
    Endpoint(RoutePattern.PUT / "api" / "accounts" / AccountId.path("accountId"))
      .walletStateEndpoint(Tag)
      .summary("Update an account")
      .description(
        "Replaces the name, supported assets, icon and tags of an account. System accounts cannot be changed."
      )
      .in[UpdateAccountBody]
      .out[AccountView]
      .errors[AccountNotFound | AccountFolderNotFound | SupportedAssetNotFound | AccountNameTaken | SystemAccountReadOnly | IconNotFound]
      .validates(AccountsValidation.update)

  val moveAccount =
    Endpoint(RoutePattern.POST / "api" / "accounts" / AccountId.path("accountId") / "move")
      .walletStateEndpoint(Tag)
      .summary("Move an account to another folder")
      .description(
        "Moves an account to another folder of the accounts tree or to the top level, at a given position. System accounts cannot be moved."
      )
      .in[MoveAccountBody]
      .out[AccountView]
      .errors[AccountNotFound | AccountFolderNotFound | SystemAccountReadOnly]
      .validates(AccountsValidation.move)

  val retireAccount =
    Endpoint(RoutePattern.POST / "api" / "accounts" / AccountId.path("accountId") / "retire")
      .walletStateEndpoint(Tag)
      .summary("Retire an account")
      .description(
        "Hides an account from new entries without deleting its history; its balance and past entries stay. Use reactivateAccount to bring it back."
      )
      .out[AccountView]
      .errors[AccountNotFound | SystemAccountReadOnly]

  val reactivateAccount =
    Endpoint(RoutePattern.POST / "api" / "accounts" / AccountId.path("accountId") / "reactivate")
      .walletStateEndpoint(Tag)
      .summary("Reactivate a retired account")
      .description(
        "Makes a retired account available for new entries again."
      )
      .out[AccountView]
      .errors[AccountNotFound]

  val endpoints: List[ApiOperation] = List(
    listAccounts.operation("listAccounts", ApiLevel.Wallet),
    createAccount.operation("createAccount", ApiLevel.Wallet),
    updateAccount.operation("updateAccount", ApiLevel.Wallet),
    moveAccount.operation("moveAccount", ApiLevel.Wallet),
    retireAccount.operation("retireAccount", ApiLevel.Wallet),
    reactivateAccount.operation("reactivateAccount", ApiLevel.Wallet)
  )
}

object AccountsEndpoints extends AccountsEndpoints
