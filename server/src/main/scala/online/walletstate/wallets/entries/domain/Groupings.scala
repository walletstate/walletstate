package online.walletstate.wallets.entries.domain

import online.walletstate.common.values.EnumCompanion
import online.walletstate.wallets.api.{AccountId, AccountType, AssetId, EntryId, SubjectId}
import zio.schema.{DeriveSchema, Schema}

import java.time.LocalDate

/** How a counted posting got its account: one account, several accounts, or none of the entry's own. */
enum AccountSource {
  case Account, Several, None
}

object AccountSource extends EnumCompanion[AccountSource] {
  given Schema[AccountSource] = DeriveSchema.gen[AccountSource]
}

/** The account of a sum and the type of its category. */
final case class AccountOfSum(source: AccountSource, account: Option[AccountId], accountType: AccountType)

/** The subject of the counted posting itself, if any, and the type of its category. */
final case class SubjectOfSum(subject: Option[SubjectId], accountType: AccountType)

/** The sum of the counted postings of a group in an asset, in the ledger's sign. */
final case class GroupTotal[K](group: K, asset: AssetId, amount: Total)

/** The sum of the counted postings of a group in an asset on a local day. */
final case class GroupDayTotal[K](group: K, asset: AssetId, day: LocalDate, amount: Total)

/** The sum of the `Conversion` postings of one entry in an asset on a local day. */
final case class EntryDayTotal(entry: EntryId, asset: AssetId, day: LocalDate, amount: Total)
