package online.walletstate.wallets.api

import online.walletstate.common.errors.*

sealed trait AssetError extends AppError

final case class AssetNotFound(id: AssetId) extends AssetError, NotFound {
  def message: String = s"Asset ${id.toLong} not found"
}

final case class GlobalAssetReadOnly(id: AssetId) extends AssetError, Forbidden {
  def message: String = s"Asset ${id.toLong} is global and cannot be changed here"
}

final case class AssetIdentifierTaken(key: IdentifierKey, value: IdentifierValue) extends AssetError, Conflict {
  def message: String = s"Another global asset already has ${key.value} = ${value.value}"
}

final case class AssetTypeLocked(id: AssetId) extends AssetError, Conflict {
  def message: String = s"The type of asset ${id.toLong} cannot change while bond terms, distributions or holdings depend on it"
}
