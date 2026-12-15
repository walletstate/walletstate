package online.walletstate.marketdata

import online.walletstate.marketdata.domain.BondAccrual
import online.walletstate.wallets.api.{AssetId, BondAmount, BondTerms, Coupon}
import zio.test.*

import java.time.LocalDate

object BondAccrualSpec extends ZIOSpecDefault {

  private def amount(s: String): BondAmount = BondAmount.from(s).getOrElse(throw new IllegalArgumentException(s))

  private def terms(face: String, issued: String, matures: String, coupons: List[(String, String)]): BondTerms =
    BondTerms(
      AssetId.fromLong(1),
      amount(face),
      AssetId.fromLong(2),
      LocalDate.parse(issued),
      LocalDate.parse(matures),
      coupons.map((d, a) => Coupon(LocalDate.parse(d), amount(a)))
    )

  private val semiannual = terms("1000", "2026-01-10", "2027-01-10", List("2026-07-10" -> "81", "2027-01-10" -> "81"))

  private def price(t: BondTerms, date: String): Option[String] = BondAccrual.price(t, LocalDate.parse(date)).map(_.value.bigDecimal.toPlainString)

  private val dates = Gen.int(0, 400).map(LocalDate.of(2025, 12, 1).plusDays(_))

  def spec = suite("Bond accrual")(
    test("halfway through a coupon period the coupon accrues linearly") {
      assertTrue(price(semiannual, "2026-10-09").contains("1040.05978261"))
    },
    test("on a coupon date the coupon is fully accrued") {
      assertTrue(price(semiannual, "2026-07-10").contains("1081"), price(semiannual, "2027-01-10").contains("1081"))
    },
    test("on the issue date nothing has accrued") {
      assertTrue(price(semiannual, "2026-01-10").contains("1000"))
    },
    test("the day after a coupon date accrues one day of the next period") {
      assertTrue(price(semiannual, "2026-07-11").contains("1000.44021739"))
    },
    test("no price before the issue or after the maturity") {
      assertTrue(price(semiannual, "2026-01-09").isEmpty, price(semiannual, "2027-01-11").isEmpty)
    },
    test("after the last coupon date and before maturity only the face value is due") {
      val t = terms("1000", "2026-01-10", "2027-06-10", List("2026-07-10" -> "81"))
      assertTrue(price(t, "2026-12-01").contains("1000"), price(t, "2026-07-10").contains("1081"))
    },
    test("a bond without coupons stays at its face value") {
      val t = terms("100", "2026-01-10", "2027-01-10", Nil)
      assertTrue(price(t, "2026-06-01").contains("100"))
    },
    test("the value is rounded half up to 8 decimal places") {
      // a third of the coupon is 0.33333333..., two thirds 0.66666667 (rounded up)
      val t = terms("1", "2026-01-01", "2026-01-04", List("2026-01-04" -> "1"))
      assertTrue(price(t, "2026-01-02").contains("1.33333333"), price(t, "2026-01-03").contains("1.66666667"))
    },
    test("coupons given out of order give the same price") {
      val shuffled = semiannual.copy(coupons = semiannual.coupons.reverse)
      assertTrue(price(shuffled, "2026-10-09").contains("1040.05978261"))
    },
    test("the price stays between the face value and the face value plus the next coupon") {
      check(dates) { date =>
        BondAccrual.price(semiannual, date) match {
          case None        => assertTrue(date.isBefore(semiannual.issuedOn) || date.isAfter(semiannual.maturesOn))
          case Some(value) =>
            val face = BigDecimal(1000)
            assertTrue(value.value >= face, value.value <= face + 81)
        }
      }
    }
  )
}
