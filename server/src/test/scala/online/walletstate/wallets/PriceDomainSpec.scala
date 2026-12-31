package online.walletstate.wallets

import online.walletstate.common.paging.{Cursor, Direction}
import online.walletstate.wallets.api.*
import online.walletstate.wallets.prices.domain.{Conversion, Quote}
import online.walletstate.wallets.prices.service.PricesConfig
import zio.test.*

import java.time.Instant

object PriceDomainSpec extends ZIOSpecDefault {

  private val uah  = AssetId.fromLong(1)
  private val usd  = AssetId.fromLong(2)
  private val btc  = AssetId.fromLong(3)
  private val eur  = AssetId.fromLong(4)
  private val flat = AssetId.fromLong(5)
  private val x    = AssetId.fromLong(6)
  private val t    = Instant.parse("2026-03-10T10:00:00Z")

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
        bad  <- PriceBodyValidation.list.validate(PriceQuery("x", Some("y"), Nil, Some(0), Some("z"))).flip
        good <- PriceBodyValidation.list.validate(PriceQuery("12", None, Nil, None, None))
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
      assertTrue(Conversion.convert(BigDecimal(5), usd, usd, t, Nil, Nil).contains(BigDecimal(5)))
    },
    test("nearest at-or-before wins") {
      val quotes = List(
        quote(usd, uah, t.minusSeconds(200), "41.0"),
        quote(usd, uah, t.minusSeconds(100), "41.5"),
        quote(usd, uah, t.plusSeconds(100), "42.0")
      )
      assertTrue(Conversion.convert(BigDecimal(100), usd, uah, t, Nil, quotes).contains(BigDecimal(4150)))
    },
    test("an inverse price is used by its reciprocal") {
      val quotes = List(quote(uah, usd, t.minusSeconds(10), "0.025"))
      assertTrue(Conversion.convert(BigDecimal(100), usd, uah, t, Nil, quotes).contains(BigDecimal(4000)))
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
    test("a price between the pair wins over any pivot") {
      val quotes = List(quote(btc, uah, t, "3000000"), quote(btc, usd, t, "91000"), quote(usd, uah, t, "41.5"))
      assertTrue(Conversion.convert(BigDecimal(1), btc, uah, t, List(usd, uah), quotes).contains(BigDecimal(3000000)))
    },
    test("through the pivot") {
      val quotes = List(quote(btc, usd, t, "91000"), quote(usd, uah, t, "41.5"))
      assertTrue(
        Conversion.convert(BigDecimal("0.1"), btc, uah, t, List(usd, uah), quotes).contains(BigDecimal("377650.0")),
        Conversion.convert(BigDecimal("0.1"), btc, uah, t, Nil, quotes).isEmpty
      )
    },
    test("between two currencies priced in hryvnias") {
      val quotes = List(quote(usd, uah, t, "41.5"), quote(eur, uah, t, "48.14"))
      val result = Conversion.convert(BigDecimal(100), eur, usd, t, List(usd, uah), quotes)
      assertTrue(
        result.exists(close(_, BigDecimal(100) * BigDecimal("48.14") / BigDecimal("41.5"))),
        result.exists(r => r.setScale(0, BigDecimal.RoundingMode.HALF_UP) == BigDecimal(116))
      )
    },
    test("a manual price in hryvnias valued in another currency") {
      val quotes = List(quote(flat, uah, t, "3320000", PriceSource.Manual), quote(usd, uah, t, "41.5"))
      val result = Conversion.convert(BigDecimal(1), flat, usd, t, List(usd, uah), quotes)
      assertTrue(result.exists(close(_, BigDecimal(80000))))
    },
    test("through both pivots") {
      val quotes = List(quote(btc, usd, t, "91000"), quote(usd, uah, t, "41.5"), quote(eur, uah, t, "48.14"))
      val result = Conversion.convert(BigDecimal("0.1"), btc, eur, t, List(usd, uah), quotes)
      assertTrue(
        result.exists(close(_, BigDecimal(9100) * BigDecimal("41.5") / BigDecimal("48.14"))),
        Conversion.convert(BigDecimal("0.1"), btc, eur, t, List(usd), quotes).isEmpty
      )
    },
    test("the first pivot first") {
      val quotes = List(quote(x, usd, t, "2"), quote(usd, eur, t, "0.9"), quote(x, uah, t, "90"), quote(uah, eur, t, "0.021"))
      assertTrue(
        Conversion.convert(BigDecimal(1), x, eur, t, List(usd, uah), quotes).exists(close(_, BigDecimal("1.8"))),
        Conversion.convert(BigDecimal(1), x, eur, t, List(uah, usd), quotes).exists(close(_, BigDecimal("1.89")))
      )
    },
    test("one pivot before two") {
      val quotes = List(quote(x, usd, t, "2"), quote(usd, uah, t, "41.5"), quote(x, uah, t, "90"), quote(uah, eur, t, "0.021"))
      val result = Conversion.convert(BigDecimal(1), x, eur, t, List(usd, uah), quotes)
      assertTrue(result.exists(close(_, BigDecimal("1.89"))))
    },
    test("a pivot that is one side of the conversion is never a hop") {
      val quotes = List(quote(btc, usd, t, "91000"), quote(usd, uah, t, "41.5"))
      assertTrue(
        Conversion.convert(BigDecimal(1), btc, usd, t, List(usd, uah), quotes).contains(BigDecimal(91000)),
        Conversion.convert(BigDecimal(1), usd, eur, t, List(usd, uah), quotes).isEmpty
      )
    },
    test("no path is empty, never zero") {
      val quotes = List(quote(btc, usd, t.plusSeconds(1), "91000"))
      assertTrue(
        Conversion.convert(BigDecimal(1), btc, uah, t, List(usd, uah), quotes).isEmpty,
        Conversion.convert(BigDecimal(1), btc, uah, t, List(usd, uah), Nil).isEmpty
      )
    },
    test("the pairs needed include the inverses and the pivot legs") {
      val needed  = Conversion.pairsNeeded(btc, eur, List(usd, uah)).toSet
      val ordered = List((btc, eur), (btc, usd), (usd, eur), (btc, uah), (uah, eur), (usd, uah), (uah, usd)).flatMap((a, b) => List((a, b), (b, a)))
      assertTrue(
        needed == ordered.toSet,
        Conversion.pairsNeeded(btc, eur, List(usd, uah)).size == needed.size,
        Conversion.pairsNeeded(usd, usd, List(usd, uah)).isEmpty,
        Conversion.pairsNeeded(usd, uah, List(usd, uah)).toSet == Set((usd, uah), (uah, usd)),
        Conversion.pairsNeeded(btc, usd, List(usd, uah)).toSet == Set((btc, usd), (usd, btc), (btc, uah), (uah, btc), (uah, usd), (usd, uah)),
        Conversion.pairsNeeded(btc, uah, Nil).toSet == Set((btc, uah), (uah, btc))
      )
    },
    test("pivots are read from a comma-separated setting") {
      assertTrue(
        PricesConfig.parsePivots(" usd, UAH,,USD ") == List("USD", "UAH"),
        PricesConfig.parsePivots("") == Nil,
        PricesConfig.parsePivots("eur") == List("EUR")
      )
    },
    test("converting there and back through the pivots returns the amount") {
      check(rate, rate, amount) { (r1, r2, a) =>
        val quotes = List(quote(btc, usd, t, r1.toString), quote(usd, uah, t, r2.toString), quote(eur, uah, t, r1.toString))
        val there  = Conversion.convert(a, btc, uah, t, List(usd, uah), quotes)
        val back   = there.flatMap(Conversion.convert(_, uah, btc, t, List(usd, uah), quotes))
        val viaTwo = Conversion.convert(a, btc, eur, t, List(usd, uah), quotes).flatMap(Conversion.convert(_, eur, btc, t, List(usd, uah), quotes))
        assertTrue(back.exists(close(_, a)), viaTwo.exists(close(_, a)))
      }
    },
    test("converting back by the inverse returns the amount") {
      check(rate, amount) { (r, a) =>
        val there = Conversion.convert(a, usd, uah, t, Nil, List(quote(usd, uah, t, r.toString)))
        val back  = there.flatMap(Conversion.convert(_, uah, usd, t, Nil, List(quote(usd, uah, t, r.toString))))
        assertTrue(back.exists(close(_, a)))
      }
    },
    test("any non-empty result is never zero for a positive amount") {
      check(rate, amount) { (r, a) =>
        val result = Conversion.convert(a, usd, uah, t, Nil, List(quote(usd, uah, t, r.toString)))
        assertTrue(result.forall(_.signum > 0))
      }
    }
  )
}
