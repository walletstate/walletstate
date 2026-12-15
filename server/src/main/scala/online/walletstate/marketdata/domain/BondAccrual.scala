package online.walletstate.marketdata.domain

import online.walletstate.wallets.api.{BondTerms, PriceValue}

import java.math.RoundingMode
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** The price of a bond: its face value plus the coupon accrued linearly since the last payment. */
object BondAccrual {
  val Scale: Int = 8

  /** The price on `date` in the face asset; none before the issue or after the maturity. */
  def price(terms: BondTerms, date: LocalDate): Option[PriceValue] =
    Option.when(!date.isBefore(terms.issuedOn) && !date.isAfter(terms.maturesOn)) {
      val coupons  = terms.coupons.sortBy(_.date.toEpochDay)
      val previous = coupons.filter(_.date.isBefore(date)).lastOption.map(_.date).getOrElse(terms.issuedOn)
      val face     = terms.faceValue.value.bigDecimal
      val value    = coupons.find(!_.date.isBefore(date)) match {
        case None       => face
        case Some(next) =>
          val span   = ChronoUnit.DAYS.between(previous, next.date)
          val passed = ChronoUnit.DAYS.between(previous, date)
          if (span <= 0) face.add(next.amount.value.bigDecimal)
          else
            face
              .multiply(java.math.BigDecimal.valueOf(span))
              .add(next.amount.value.bigDecimal.multiply(java.math.BigDecimal.valueOf(passed)))
              .divide(java.math.BigDecimal.valueOf(span), Scale, RoundingMode.HALF_UP)
      }
      val rounded = value.setScale(Scale, RoundingMode.HALF_UP).stripTrailingZeros
      PriceValue.unchecked(BigDecimal(if (rounded.scale < 0) rounded.setScale(0) else rounded))
    }
}
