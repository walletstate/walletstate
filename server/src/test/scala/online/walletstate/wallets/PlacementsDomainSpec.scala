package online.walletstate.wallets

import online.walletstate.wallets.analytics.domain.{PlacedSum, Placement, Placements}
import online.walletstate.wallets.api.AssetId
import zio.test.*

object PlacementsDomainSpec extends ZIOSpecDefault {

  private def asset(n: Long): AssetId = AssetId.fromLong(n)

  private val uah   = asset(1)
  private val usd   = asset(2)
  private val bond  = asset(3)
  private val fundA = asset(4)
  private val fundC = asset(5)
  private val btc   = asset(6)
  private val eth   = asset(7)
  private val money = Set(uah, usd)

  private def sum(a: AssetId, amount: String): (AssetId, BigDecimal) = a -> BigDecimal(amount)

  private def placed(placement: Placement, a: AssetId, amount: String) = PlacedSum(placement, a, BigDecimal(amount))

  def spec = suite("Money put into assets")(
    test("Bond bought with a fee") {
      assertTrue(Placements.trade(List(sum(uah, "10000"), sum(bond, "-10")), money) == List(placed(Placement.holding(bond), uah, "10000")))
    },
    test("One holding for another") {
      assertTrue(
        Placements.trade(List(sum(btc, "1"), sum(eth, "-20")), money) ==
          List(placed(Placement.holding(eth), btc, "1"), placed(Placement.holding(btc), btc, "-1")),
        Placements.trade(List(sum(eth, "-20"), sum(btc, "1")), money) ==
          List(placed(Placement.holding(eth), btc, "1"), placed(Placement.holding(btc), btc, "-1"))
      )
    },
    test("Two holdings in one entry") {
      assertTrue(
        Placements.trade(List(sum(uah, "5000"), sum(fundA, "-10"), sum(fundC, "-4")), money) == List(placed(Placement.several, uah, "5000")),
        Placements.trade(List(sum(uah, "100"), sum(btc, "1"), sum(eth, "-20")), money) == List(placed(Placement.several, uah, "100")),
        Placements.trade(List(sum(btc, "-1"), sum(eth, "-20")), money) == Nil,
        Placements.trade(List(sum(btc, "1"), sum(eth, "-20"), sum(fundA, "-1")), money) == Nil
      )
    },
    test("Money for money") {
      assertTrue(Placements.trade(List(sum(uah, "4200"), sum(usd, "-100")), money) == Nil)
    }
  )
}
