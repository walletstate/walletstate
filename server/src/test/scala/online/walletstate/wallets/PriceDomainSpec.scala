package online.walletstate.wallets

import online.walletstate.common.paging.{Cursor, Direction}
import online.walletstate.wallets.api.*
import online.walletstate.wallets.prices.domain.{Conversion, Quote}
import zio.test.*

import java.time.Instant

object PriceDomainSpec extends ZIOSpecDefault {

  private val uah = AssetId.fromLong(1)
  private val usd = AssetId.fromLong(2)
  private val btc = AssetId.fromLong(3)
  private val t   = Instant.parse("2026-03-10T10:00:00Z")

  private def quote(base: AssetId, quoteAsset: AssetId, at: Instant, value: String, source: PriceSource = PriceSource.Market) =
    Quote(base, quoteAsset, at, source, BigDecimal(value))

  private val rate =
    Gen.bigDecimal(BigDecimal("0.0001"), BigDecimal("100000")).map(_.setScale(8, BigDecimal.RoundingMode.HALF_UP).max(BigDecimal("0.0001")))
  private val amount = Gen.bigDecimal(BigDecimal("0.01"), BigDecimal("1000000"))

  private def close(a: BigDecimal, b: BigDecimal): Boolean = (a - b).abs <= (b.abs * BigDecimal("1e-25"))

  def spec = suite("Price domain")(
    test("a price value is positive and keeps its digits") {
      assertTrue(
        PriceValue.from("41.52").map(_.value).contains(BigDecimal("41.52")),
        PriceValue.from("0.000000000000000001").isDefined,
        PriceValue.from("0").isEmpty,
        PriceValue.from("-1").isEmpty,
        PriceValue.from("abc").isEmpty,
        PriceValue.from("1.0000000000000000001").isEmpty
      )
    },
    test("invalid fields are reported together") {
      val bad = PriceBody(usd, usd, t, "0")
      for {
        failed <- PriceBodyValidation.price.validate(bad).flip
        fine   <- PriceBodyValidation.price.validate(PriceBody(usd, uah, t, "41.5"))
      } yield assertTrue(failed.fields.map(_.field).sorted == List("quote", "value"), fine.value.value == BigDecimal("41.5"))
    },
    test("a list request needs an asset and bounds the page") {
      for {
        bad  <- PriceBodyValidation.list.validate(PriceQuery("x", Some("y"), Some(0), Some("z"))).flip
        good <- PriceBodyValidation.list.validate(PriceQuery("12", None, None, None))
      } yield assertTrue(bad.fields.map(_.field).sorted == List("asset", "counter", "cursor", "limit"), good.page.limit == 50)
    },
    test("an admin list request is optional everywhere, and reports invalid parameters together") {
      val empty = AdminPriceQuery(None, None, Nil, Nil, None, None, None, None)
      val from  = "2026-12-02T00:00:00Z"
      val bad   = empty.copy(
        counter = Some("1"),
        from = Some(from),
        to = Some("2026-12-01T00:00:00Z"),
        limit = Some(0),
        cursor = Some("z"),
        base = (1 to 51).map(_.toString).toList,
        quote = List("x")
      )
      for {
        all    <- PriceBodyValidation.adminList.validate(empty)
        failed <- PriceBodyValidation.adminList.validate(bad).flip
        equal  <- PriceBodyValidation.adminList.validate(empty.copy(from = Some(from), to = Some(from)))
        copies <- PriceBodyValidation.adminList.validate(empty.copy(base = List.fill(51)("7")))
        words  <- PriceBodyValidation.adminList.validate(empty.copy(from = Some("yesterday"), limit = Some(0))).flip
        sides  <- PriceBodyValidation.adminList.validate(empty.copy(base = List("1", " 2 ", "1"), asset = Some("3"), counter = Some("4")))
      } yield assertTrue(
        all.asset.isEmpty && all.bases.isEmpty && all.quotes.isEmpty && all.from.isEmpty && all.page.limit == 50,
        failed.fields.map(_.field).sorted == List("asset", "base", "cursor", "limit", "quote[0]", "to"),
        copies.bases == List(AssetId.fromLong(7)),
        equal.from.isDefined && equal.from == equal.to,
        words.fields.map(_.field).sorted == List("from", "limit"),
        sides.bases == List(AssetId.fromLong(1), AssetId.fromLong(2)),
        sides.counter.contains(AssetId.fromLong(4))
      )
    },
    test("a price cursor round-trips") {
      val key = PriceKey(Instant.parse("2026-03-10T10:00:00.123456Z"), 1, 42L)
      val c   = Cursor(key, Direction.Forward)
      assertTrue(Cursor.decode[PriceKey](Cursor.encode(c)).contains(c))
    },
    test("an amount keeps its asset") {
      assertTrue(Conversion.convert(BigDecimal(5), usd, usd, t, None, Nil).contains(BigDecimal(5)))
    },
    test("nearest at-or-before wins") {
      val quotes = List(
        quote(usd, uah, t.minusSeconds(200), "41.0"),
        quote(usd, uah, t.minusSeconds(100), "41.5"),
        quote(usd, uah, t.plusSeconds(100), "42.0")
      )
      assertTrue(Conversion.convert(BigDecimal(100), usd, uah, t, None, quotes).contains(BigDecimal(4150)))
    },
    test("an inverse price is used by its reciprocal") {
      val quotes = List(quote(uah, usd, t.minusSeconds(10), "0.025"))
      assertTrue(Conversion.convert(BigDecimal(100), usd, uah, t, None, quotes).contains(BigDecimal(4000)))
    },
    test("ties at one instant: manual, derived, market; direct before inverse") {
      def pick(quotes: List[Quote]) = Conversion.rate(usd, uah, t, quotes)
      val market                    = quote(usd, uah, t, "40", PriceSource.Market)
      val derived                   = quote(usd, uah, t, "41", PriceSource.Derived)
      val manual                    = quote(usd, uah, t, "42", PriceSource.Manual)
      val inverse                   = quote(uah, usd, t, "0.02", PriceSource.Market)
      assertTrue(
        pick(List(market, derived, manual)).contains(BigDecimal(42)),
        pick(List(market, derived)).contains(BigDecimal(41)),
        pick(List(inverse, market)).contains(BigDecimal(40)),
        pick(List(market, quote(uah, usd, t, "0.02", PriceSource.Manual))).contains(BigDecimal(50))
      )
    },
    test("a fresher market price beats an older exchange") {
      val quotes = List(quote(uah, usd, t.minusSeconds(30), "0.024", PriceSource.Derived), quote(usd, uah, t.minusSeconds(1), "41.5"))
      assertTrue(Conversion.rate(usd, uah, t, quotes).contains(BigDecimal("41.5")))
    },
    test("one hop through the pivot") {
      val quotes = List(quote(btc, usd, t, "91000"), quote(usd, uah, t, "41.5"))
      assertTrue(
        Conversion.convert(BigDecimal("0.1"), btc, uah, t, Some(usd), quotes).contains(BigDecimal("377650.0")),
        Conversion.convert(BigDecimal("0.1"), btc, uah, t, None, quotes).isEmpty
      )
    },
    test("no path is empty, never zero") {
      val quotes = List(quote(btc, usd, t.plusSeconds(1), "91000"))
      assertTrue(
        Conversion.convert(BigDecimal(1), btc, uah, t, Some(usd), quotes).isEmpty,
        Conversion.convert(BigDecimal(1), btc, uah, t, Some(usd), Nil).isEmpty
      )
    },
    test("the pairs needed include the inverses and the pivot legs") {
      val needed = Conversion.pairsNeeded(btc, uah, Some(usd)).toSet
      assertTrue(
        needed == Set((btc, uah), (uah, btc), (btc, usd), (usd, btc), (usd, uah), (uah, usd)),
        Conversion.pairsNeeded(usd, usd, Some(usd)).isEmpty,
        Conversion.pairsNeeded(usd, uah, Some(usd)).toSet == Set((usd, uah), (uah, usd))
      )
    },
    test("converting back by the inverse returns the amount") {
      check(rate, amount) { (r, a) =>
        val there = Conversion.convert(a, usd, uah, t, None, List(quote(usd, uah, t, r.toString)))
        val back  = there.flatMap(Conversion.convert(_, uah, usd, t, None, List(quote(usd, uah, t, r.toString))))
        assertTrue(back.exists(close(_, a)))
      }
    },
    test("any non-empty result is never zero for a positive amount") {
      check(rate, amount) { (r, a) =>
        val result = Conversion.convert(a, usd, uah, t, None, List(quote(usd, uah, t, r.toString)))
        assertTrue(result.forall(_.signum > 0))
      }
    }
  )
}
