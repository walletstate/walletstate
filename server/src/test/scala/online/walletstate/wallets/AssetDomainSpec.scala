package online.walletstate.wallets

import online.walletstate.common.paging.{Cursor, Direction}
import online.walletstate.wallets.api.*
import zio.test.*

object AssetDomainSpec extends ZIOSpecDefault {

  def spec = suite("Asset domain")(
    test("ticker keeps case, is trimmed and has no inner whitespace") {
      assertTrue(
        Ticker.from(" wstETH ").map(_.value).contains("wstETH"),
        Ticker.from("A B").isEmpty,
        Ticker.from("").isEmpty,
        Ticker.from("x" * 21).isEmpty,
        Ticker.from("x" * 20).isDefined
      )
    },
    test("name and symbol lengths") {
      assertTrue(
        AssetName.from("x" * 64).isDefined,
        AssetName.from("x" * 65).isEmpty,
        AssetName.from("  ").isEmpty,
        AssetSymbol.from("₴").isDefined,
        AssetSymbol.from("x" * 9).isEmpty
      )
    },
    test("scale is 0 to 18") {
      assertTrue(Scale.from(0).isDefined, Scale.from(18).isDefined, Scale.from(-1).isEmpty, Scale.from(19).isEmpty)
    },
    test("identifier keys and values") {
      assertTrue(
        IdentifierKey.from("iso4217").isDefined,
        IdentifierKey.from("a_b-c.d9").isDefined,
        IdentifierKey.from("ISIN").isEmpty,
        IdentifierKey.from("isin code").isEmpty,
        IdentifierKey.from("x" * 33).isEmpty,
        IdentifierValue.from(" UAH ").map(_.value).contains("UAH"),
        IdentifierValue.from("x" * 129).isEmpty
      )
    },
    test("type and scope names") {
      assertTrue(
        AssetType.constraint.validate("RealEstate").toOption.contains(AssetType.RealEstate),
        AssetType.constraint.validate("Shares").toOption.isEmpty,
        AssetScope.constraint.validate("Global").toOption.contains(AssetScope.Global)
      )
    },
    test("an asset cursor survives a round trip in both directions") {
      check(Gen.string, Gen.long(0L, Long.MaxValue), Gen.fromIterable(Direction.values.toList)) { (key, n, direction) =>
        val cursor = Cursor(AssetKey(key, AssetId.fromLong(n)), direction)
        assertTrue(Cursor.decode[AssetKey](Cursor.encode(cursor)).contains(cursor))
      }
    },
    test("malformed cursors are rejected") {
      assertTrue(
        Cursor.decode[AssetKey]("%%%").isEmpty,
        Cursor.decode[AssetKey]("").isEmpty,
        Cursor.decode[AssetKey]("bm90LWEtY3Vyc29y").isEmpty,
        Cursor.decode[AssetKey](java.util.Base64.getUrlEncoder.withoutPadding.encodeToString("X1:usd".getBytes)).isEmpty
      )
    }
  )
}
