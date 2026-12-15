package online.walletstate.wallets.accounts.domain

import online.walletstate.wallets.api.AccountType
import online.walletstate.wallets.folders.domain.FolderKind

/** Pure rules for the list order of accounts; positions within a folder are kept by `Positions`. */
object AccountOrder {

  extension (t: AccountType) {

    /** The folder kind (tree) the account type lives in. */
    def folderKind: FolderKind = t match {
      case AccountType.Asset | AccountType.Liability | AccountType.Equity => FolderKind.Accounts
      case AccountType.Income                                             => FolderKind.Income
      case AccountType.Expense                                            => FolderKind.Expense
    }
  }

  val MaxAccounts: Int = 1000

  private val trees: List[FolderKind] = List(FolderKind.Accounts, FolderKind.Income, FolderKind.Expense)

  /** The list order: tree, system accounts after the accounts tree, top level before folders, then `idx`. */
  def listing(accounts: List[Account]): List[Account] =
    accounts.sortBy(a => (trees.indexOf(a.`type`.folderKind), if (a.isSystem) 1 else 0, a.folderId.map(_.toLong).getOrElse(-1L), a.idx, a.id.toLong))
}
