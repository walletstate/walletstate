package online.walletstate.wallets.prices.domain

import online.walletstate.common.errors.*

sealed trait ValuationError extends AppError

final case class ValuationAssetRequired() extends ValuationError, Conflict {
  def message: String = "Choose the asset to value in: the wallet has no reporting currency"
}
