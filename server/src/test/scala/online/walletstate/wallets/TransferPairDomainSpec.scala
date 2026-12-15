package online.walletstate.wallets

import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.values.{Tag, TagKey, TagValue, Tags}
import online.walletstate.wallets.api.{AccountId, AccountType, Amount, AssetId, EntryDescription, EntryId, EntryKind}
import online.walletstate.wallets.entries.domain.{Entry, Ledger, Posting}
import online.walletstate.wallets.unsorted.domain.*
import zio.test.*

import java.time.{Duration, Instant}

object TransferPairDomainSpec extends ZIOSpecDefault {

  private def acc(n: Int): AccountId = AccountId.fromLong(n.toLong)
  private def ast(n: Int): AssetId   = AssetId.fromLong(n.toLong)
  private def amt(s: String): Amount = Amount.from(s).get

  private val Unsorted  = acc(1)
  private val Black     = acc(10)
  private val White     = acc(11)
  private val Privat    = acc(12)
  private val Groceries = acc(30)
  private val Fees      = acc(31)
  private val UAH       = ast(1)
  private val USD       = ast(2)

  private val types: Map[AccountId, AccountType] =
    Map(Unsorted -> AccountType.Equity, Black -> AccountType.Asset, White -> AccountType.Asset, Privat -> AccountType.Liability) ++
      (20 to 29).map(n => acc(n) -> AccountType.Asset) ++ (40 to 49).map(n => acc(n) -> AccountType.Asset) ++
      Map(Groceries -> AccountType.Expense, Fees -> AccountType.Expense)

  private val At = Instant.parse("2026-12-10T14:05:00Z")

  private def p(account: AccountId, amount: String, asset: AssetId = UAH): Posting = Posting(account, asset, amt(amount), None, Tags.empty)

  private def tags(pairs: (String, String)*): Tags =
    Tags.of(pairs.map((k, v) => Tag(TagKey.from(k).get, TagValue.from(v).get)))

  private def entry(
      id: Long,
      postings: List[Posting],
      at: Instant = At,
      version: Int = 1,
      description: Option[String] = None,
      entryTags: Tags = Tags.empty
  ): Entry =
    Entry(
      EntryId.fromLong(id),
      WalletId.fromLong(1L),
      version,
      at,
      description.map(d => EntryDescription.from(d).get),
      None,
      entryTags,
      UserId.fromLong(1L),
      Instant.EPOCH,
      postings
    )

  private def half(e: Entry, merged: Boolean = false): Option[Half] = TransferPair.half(e, Unsorted, types, merged)

  private def halfOf(e: Entry): Half = half(e).get

  private val out500 = entry(1, List(p(Black, "-500"), p(Unsorted, "500")), description = Some("На білу картку"))
  private val in500  = entry(2, List(p(White, "500"), p(Unsorted, "-500")), at = At.plusSeconds(60), description = Some("З чорної картки"))

  private def totals(postings: List[Posting]): Map[(AccountId, AssetId), BigDecimal] =
    postings.groupMapReduce(x => (x.account, x.asset))(_.amount.value)(Ledger.add).filter(_._2.signum != 0)

  private final case class Halves(out: Entry, in: Entry)

  // A half is its Unsorted posting and rest of its postings: parts on accounts of the pool, and perhaps a balanced fee, in the same asset.
  private def genHalf(id: Long, pool: Int, sign: Int, total: Int, asset: AssetId): Gen[Any, Entry] =
    for {
      cuts <- Gen.listOfBounded(0, 2)(Gen.int(1, math.max(1, total - 1)))
      points = (0 :: cuts.filter(c => c > 0 && c < total).distinct.sorted ::: List(total)).distinct
      parts  = points.zip(points.tail).map((a, b) => BigDecimal(b - a) / 100)
      fee <- Gen.option(Gen.int(1, 500).map(BigDecimal(_) / 100))
      accounts = parts.indices.toList.map(i => acc(pool + i))
    } yield {
      val spread = parts.zip(accounts).map((part, account) => p(account, (-sign * part).toString, asset))
      val feeP   = fee.toList.flatMap(f => List(p(acc(pool + 5), (-sign * f).toString, asset), p(Fees, (sign * f).toString, asset)))
      entry(id, p(Unsorted, (sign * parts.sum).toString, asset) :: spread ::: feeP)
    }

  private val genHalves: Gen[Any, Halves] =
    for {
      total <- Gen.int(2, 100000)
      asset <- Gen.oneOf(Gen.const(UAH), Gen.const(USD))
      out   <- genHalf(1, 20, 1, total, asset)
      in    <- genHalf(2, 40, -1, total, asset)
    } yield Halves(out, in)

  def spec = suite("Transfer pair rules")(
    suite("Halves and pairs")(
      test("a half has one posting on Unsorted and one on an Asset or Liability account") {
        assertTrue(
          half(out500).exists(h => h.unsorted.amount == amt("500") && h.rest == List(p(Black, "-500")) && h.held == Set(Black)),
          half(entry(3, List(p(Privat, "-500"), p(Unsorted, "500")))).isDefined,
          half(entry(3, List(p(Black, "-500"), p(Unsorted, "250"), p(Unsorted, "250")))).isEmpty,
          half(entry(3, List(p(Groceries, "-500"), p(Unsorted, "500")))).isEmpty,
          half(entry(3, List(p(Black, "-500"), p(Groceries, "500")))).isEmpty
        )
      },
      test("a merged transfer is not a half") {
        assertTrue(half(out500, merged = true).isEmpty)
      },
      test("card to card is a pair, the half with the positive Unsorted amount being the outgoing one") {
        val a = TransferPair.pair(halfOf(out500), halfOf(in500))
        val b = TransferPair.pair(halfOf(in500), halfOf(out500))
        assertTrue(
          a.exists(x => x.outgoing.entry.id == out500.id && x.incoming.entry.id == in500.id),
          b == a,
          TransferPair.ordered(halfOf(out500), halfOf(in500)).isDefined,
          TransferPair.ordered(halfOf(in500), halfOf(out500)).isEmpty
        )
      },
      test("a purchase and its cancellation on one card are not a pair") {
        val purchase     = entry(3, List(p(Black, "-300"), p(Unsorted, "300")))
        val cancellation = entry(4, List(p(Black, "300"), p(Unsorted, "-300")))
        assertTrue(TransferPair.pair(halfOf(purchase), halfOf(cancellation)).isEmpty)
      },
      test("different amounts or assets are not a pair") {
        val out   = entry(3, List(p(Black, "-1005"), p(Unsorted, "1005")))
        val inUah = entry(4, List(p(White, "1000"), p(Unsorted, "-1000")))
        val inUsd = entry(5, List(p(White, "1005", USD), p(Unsorted, "-1005", USD)))
        val exact = entry(6, List(p(White, "1005.00"), p(Unsorted, "-1005.00")))
        assertTrue(
          TransferPair.pair(halfOf(out), halfOf(inUah)).isEmpty,
          TransferPair.pair(halfOf(out), halfOf(inUsd)).isEmpty,
          TransferPair.pair(halfOf(out), halfOf(exact)).isDefined
        )
      },
      test("two halves are a pair with at most 102 postings together") {
        def many(id: Long, sign: Int, balancedPairs: Int, account: AccountId): Entry = {
          val extra = (1 to balancedPairs).toList.flatMap(i => List(p(account, (-sign).toString, ast(100 + i)), p(Fees, sign.toString, ast(100 + i))))
          entry(id, p(account, (-sign * 500).toString) :: p(Unsorted, (sign * 500).toString) :: extra)
        }
        val fits = (many(3, 1, 25, Black), many(4, -1, 24, White))
        val over = (many(5, 1, 25, Black), many(6, -1, 25, White))
        assertTrue(
          fits._1.postings.size + fits._2.postings.size == 102,
          TransferPair.pair(halfOf(fits._1), halfOf(fits._2)).isDefined,
          over._1.postings.size + over._2.postings.size == 104,
          TransferPair.pair(halfOf(over._1), halfOf(over._2)).isEmpty
        )
      },
      test("an entry is not a pair with itself") {
        assertTrue(TransferPair.pair(halfOf(out500), halfOf(out500)).isEmpty)
      },
      test("halves are close at most the window apart, the limits included") {
        def at(d: Duration) = TransferPair.pair(halfOf(out500), halfOf(entry(2, List(p(White, "500"), p(Unsorted, "-500")), at = At.plus(d)))).get
        assertTrue(
          TransferPair.within(at(Duration.ofMinutes(10)), TransferPair.AutomaticWindow),
          !TransferPair.within(at(Duration.ofMinutes(10).plusSeconds(1)), TransferPair.AutomaticWindow),
          TransferPair.within(at(Duration.ofMinutes(-10)), TransferPair.AutomaticWindow),
          TransferPair.within(at(Duration.ofHours(72)), TransferPair.ProposedWindow),
          !TransferPair.within(at(Duration.ofHours(73)), TransferPair.ProposedWindow)
        )
      },
      test("partners are the pairs within the window") {
        val others = List(
          halfOf(entry(2, List(p(White, "500"), p(Unsorted, "-500")), at = At.minusSeconds(60))),
          halfOf(entry(3, List(p(Privat, "500"), p(Unsorted, "-500")), at = At.plusSeconds(120))),
          halfOf(entry(4, List(p(Privat, "500"), p(Unsorted, "-500")), at = At.plus(Duration.ofMinutes(11)))),
          halfOf(entry(5, List(p(Privat, "600"), p(Unsorted, "-600")))),
          halfOf(entry(6, List(p(Black, "500"), p(Unsorted, "-500"))))
        )
        val all = TransferPair.partners(halfOf(out500), others, TransferPair.AutomaticWindow).map(_.incoming.entry.id.toLong)
        assertTrue(all == List(2L, 3L))
      },
      test("halves are untouched at version 1") {
        val edited = entry(2, List(p(White, "500"), p(Unsorted, "-500")), version = 2)
        assertTrue(
          TransferPair.untouched(TransferPair.pair(halfOf(out500), halfOf(in500)).get),
          !TransferPair.untouched(TransferPair.pair(halfOf(out500), halfOf(edited)).get)
        )
      }
    ),
    suite("Merged entry")(
      test("a plain transfer keeps the outgoing time and description and the postings of both") {
        val data = TransferPair.merged(TransferPair.pair(halfOf(out500), halfOf(in500)).get)
        assertTrue(
          data.datetime == At,
          data.description.map(_.value).contains("На білу картку"),
          data.kind.contains(EntryKind.Transfer),
          data.postings == List(p(Black, "-500"), p(White, "500"))
        )
      },
      test("the description of the incoming entry is taken when the outgoing one has none") {
        val out  = entry(1, List(p(Black, "-500"), p(Unsorted, "500")))
        val data = TransferPair.merged(TransferPair.pair(halfOf(out), halfOf(in500)).get)
        assertTrue(data.description.map(_.value).contains("З чорної картки"))
      },
      test("a fee on one half is kept") {
        val out  = entry(1, List(p(Black, "-1000"), p(Unsorted, "1000"), p(Black, "-5"), p(Fees, "5")))
        val in   = entry(2, List(p(White, "1000"), p(Unsorted, "-1000")))
        val data = TransferPair.merged(TransferPair.pair(halfOf(out), halfOf(in)).get)
        assertTrue(data.postings == List(p(Black, "-1000"), p(Black, "-5"), p(Fees, "5"), p(White, "1000")))
      },
      test("the tags of both are kept, the outgoing value winning for a shared key") {
        import Tags.toList
        val out  = entry(1, List(p(Black, "-500"), p(Unsorted, "500")), entryTags = tags("a" -> "out", "b" -> "out"))
        val in   = entry(2, List(p(White, "500"), p(Unsorted, "-500")), entryTags = tags("b" -> "in", "c" -> "in"))
        val data = TransferPair.merged(TransferPair.pair(halfOf(out), halfOf(in)).get)
        assertTrue(data.tags.toList.map(t => TagKey.value(t.key) -> TagValue.value(t.value)) == List("a" -> "out", "b" -> "out", "c" -> "in"))
      },
      test("at most 20 tags are kept, the outgoing ones first") {
        import Tags.toList
        val outTags = tags((1 to 15).map(i => f"o$i%02d" -> "x")*)
        val inTags  = tags((1 to 15).map(i => f"i$i%02d" -> "y")*)
        val out     = entry(1, List(p(Black, "-500"), p(Unsorted, "500")), entryTags = outTags)
        val in      = entry(2, List(p(White, "500"), p(Unsorted, "-500")), entryTags = inTags)
        val kept    = TransferPair.merged(TransferPair.pair(halfOf(out), halfOf(in)).get).tags.toList.map(t => TagKey.value(t.key))
        assertTrue(kept.size == 20, (1 to 15).forall(i => kept.contains(f"o$i%02d")), kept.count(_.startsWith("i")) == 5)
      },
      test("subjects and tags on postings stay as they were") {
        val tagged = Posting(Black, UAH, amt("-500"), None, tags("k" -> "v"))
        val out    = entry(1, List(tagged, p(Unsorted, "500")))
        val data   = TransferPair.merged(TransferPair.pair(halfOf(out), halfOf(in500)).get)
        assertTrue(data.postings.head == tagged)
      },
      test("a merged entry balances and leaves every account but Unsorted with the same sum") {
        check(genHalves) { halves =>
          val pair   = TransferPair.pair(halfOf(halves.out), halfOf(halves.in))
          val merged = pair.map(TransferPair.merged)
          val before = totals(halves.out.postings ++ halves.in.postings).filterNot(_._1._1 == Unsorted)
          assertTrue(
            pair.isDefined,
            merged.exists(m => Ledger.imbalances(m.postings).isEmpty),
            merged.exists(m => totals(m.postings) == before),
            merged.exists(m => !m.postings.exists(_.account == Unsorted)),
            merged.exists(_.postings.size == halves.out.postings.size + halves.in.postings.size - 2)
          )
        }
      },
      test("the merge is the same whichever half is given first") {
        check(genHalves) { halves =>
          assertTrue(
            TransferPair.pair(halfOf(halves.out), halfOf(halves.in)).map(TransferPair.merged) ==
              TransferPair.pair(halfOf(halves.in), halfOf(halves.out)).map(TransferPair.merged)
          )
        }
      }
    )
  )
}
