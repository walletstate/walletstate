package online.walletstate.wallets.entries.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.Rule
import online.walletstate.common.values.DecimalCompanion

/** An amount of a simple form: positive; JSON string. */
opaque type PositiveAmount = BigDecimal

object PositiveAmount extends DecimalCompanion[PositiveAmount](Some(Rule.Positive), _.signum > 0) {
  given Example[PositiveAmount] = Example.of(BigDecimal("100.00"))
}

/** A sum of postings, zero included; JSON string. */
opaque type Total = BigDecimal

object Total extends DecimalCompanion[Total](None, _ => true) {
  val Zero: Total = BigDecimal(0)

  given Example[Total] = Example.of(BigDecimal("100.00"))

  extension (t: Total) def isZero: Boolean = t.signum == 0
}
