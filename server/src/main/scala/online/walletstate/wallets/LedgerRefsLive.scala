package online.walletstate.wallets

import online.walletstate.common.context.WalletIO
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.values.Zone
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.{AccountId, AccountRef, AccountRole, AssetId, LedgerRefs}
import online.walletstate.wallets.assets.service.WalletAssetsService
import online.walletstate.wallets.management.service.WalletZones
import zio.*

/** The reads other modules need, over the areas' in-transaction methods. */
final case class LedgerRefsLive(quill: WalletStateQuill, accountService: AccountsService, walletAssets: WalletAssetsService, zones: WalletZones)
    extends LedgerRefs {

  def accounts(ids: Set[AccountId]): WalletIO[Nothing, List[AccountRef]] =
    quill.inWallet(accountService.accountsInTransaction(ids.toList)).map(_.map(_.ref))

  def enabledAssets(ids: Set[AssetId]): WalletIO[Nothing, Set[AssetId]] = quill.inWallet(walletAssets.enabledInTransaction(ids.toList))

  def systemAccount(role: AccountRole): WalletIO[Nothing, AccountId] = quill.inWallet(accountService.systemAccountInTransaction(role))

  def zone: WalletIO[Nothing, Zone] = quill.inWallet(zones.inTransaction)
}

object LedgerRefsLive {
  val layer = ZLayer.fromFunction(LedgerRefsLive.apply)
}
