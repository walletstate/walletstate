package online.walletstate.wallets.management.domain

import online.walletstate.common.errors.*
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion, Zone}
import online.walletstate.wallets.api.AssetId
import zio.schema.annotation.fieldName
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

opaque type WalletName = String

object WalletName extends ValueCompanion[String, WalletName](Constraint.text(maxLength = 64)) {
  given Example[WalletName] = Example.of("Personal")
}

enum WalletRole {
  case Owner, Member
}

object WalletRole extends EnumCompanion[WalletRole] {
  given Schema[WalletRole] = DeriveSchema.gen[WalletRole]
}

// `displayAssetId` is the reporting currency; the API names it `displayAsset`.
final case class Wallet(
    id: WalletId,
    name: WalletName,
    zone: Zone,
    @fieldName("displayAsset") displayAssetId: Option[AssetId],
    createdBy: UserId,
    createdAt: Instant
)

object Wallet {
  given Schema[Wallet] = DeriveSchema.gen[Wallet]
}

final case class WalletUser(walletId: WalletId, userId: UserId, role: WalletRole, addedAt: Instant)

/** The body of `PUT /api/wallets/current`: every changeable field; a null `displayAsset` clears the reporting currency. */
final case class UpdateWallet(name: String, zone: String, displayAsset: Option[AssetId])

object UpdateWallet {
  given Schema[UpdateWallet] = DeriveSchema.gen[UpdateWallet]
}

/** A valid `UpdateWallet`. */
final case class WalletUpdate(name: WalletName, zone: Zone, displayAsset: Option[AssetId])

/** A valid `CreateWallet`. */
final case class NewWallet(name: WalletName, zone: Zone)

/** The supported zones and the old names that map to them. */
final case class ZoneList(zones: List[Zone], links: Map[String, Zone])

object ZoneList {
  given Schema[ZoneList] = DeriveSchema.gen[ZoneList]
}

/** A wallet in the caller's list, with the caller's role in it. */
final case class WalletSummary(id: WalletId, name: WalletName, role: WalletRole)

object WalletSummary {
  given Schema[WalletSummary] = DeriveSchema.gen[WalletSummary]
}

final case class CreateWallet(name: String, zone: String)

object CreateWallet {
  given Schema[CreateWallet] = DeriveSchema.gen[CreateWallet]
}
