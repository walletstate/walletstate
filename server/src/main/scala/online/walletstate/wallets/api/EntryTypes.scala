package online.walletstate.wallets.api

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.{Constraint, Rule}
import online.walletstate.common.values.{DecimalCompanion, EnumCompanion, ValueCompanion}
import zio.schema.{DeriveSchema, Schema}

enum EntryKind {
  case Spending, Income, Transfer, Exchange, Opening, Other
}

object EntryKind extends EnumCompanion[EntryKind] {
  given Schema[EntryKind] = DeriveSchema.gen[EntryKind]
}

opaque type EntryDescription = String

object EntryDescription extends ValueCompanion[String, EntryDescription](Constraint.text(maxLength = 500)) {
  given Example[EntryDescription] = Example.of("Продукти")
}

/** A signed, non-zero decimal of a posting; JSON string. */
opaque type Amount = BigDecimal

object Amount extends DecimalCompanion[Amount](Some(Rule.NonZero), _.signum != 0) {
  given Example[Amount] = Example.of(BigDecimal("100.00"))
}

/** An asset whose postings do not sum to zero. */
final case class Imbalance(asset: AssetId, sum: Amount)

object Imbalance {
  given Schema[Imbalance] = DeriveSchema.gen[Imbalance]
}
