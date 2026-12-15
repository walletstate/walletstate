package online.walletstate.imports

import online.walletstate.common.ids.WalletId
import online.walletstate.common.values.TagKey
import online.walletstate.imports.domain.*
import online.walletstate.imports.service.PayloadExtraction
import online.walletstate.wallets.api.*
import zio.test.*

import java.time.{Instant, ZoneId}

object ImportsEngineSpec extends ZIOSpecDefault {

  private val Kyiv = ZoneId.of("Europe/Kyiv")

  private def fn(s: String): FieldName     = FieldName.from(s).get
  private def src(s: String): FieldSource  = FieldSource.from(s).get
  private def txt(s: String): MatchText    = MatchText.from(s).get
  private def bound(s: String): RangeBound = RangeBound.from(s).get
  private def target(n: Long): TargetId    = TargetId.fromLong(n)
  private def acc(n: Long): AccountId      = AccountId.fromLong(n)
  private def ast(n: Long): AssetId        = AssetId.fromLong(n)

  private def field(name: String, source: String, tpe: FieldType, transform: Transform = Transform.Plain): Field =
    Field(fn(name), src(source), tpe, transform)

  private def scaled(n: Int): Transform     = Transform.Plain.copy(scale = n)
  private def pattern(p: String): Transform = Transform.Plain.copy(format = Some(DateFormat.from(p).get))

  private def lookup(id: Long, target: LookupTarget, default: Option[Long], entries: (Matcher, Long)*): Lookup =
    Lookup(
      LookupId.fromLong(id),
      WalletId.fromLong(1L),
      LookupName.from(s"L$id").get,
      target,
      default.map(this.target),
      entries.toList.map((m, t) => LookupEntry(m, this.target(t)))
    )

  private def exact(s: String): Matcher                = Matcher.ExactMatch(txt(s))
  private def keyword(s: String): Matcher              = Matcher.KeywordMatch(txt(s))
  private def range(from: String, to: String): Matcher = Matcher.RangeMatch(bound(from), bound(to))

  private val MonoBlack = 10L
  private val Savings   = 11L
  private val Groceries = 20L
  private val BankFees  = 50L
  private val Unsorted  = 99L
  private val Uah       = 980L
  private val Usd       = 840L

  private def ref(
      id: Long,
      tpe: AccountType,
      assets: List[Long] = Nil,
      role: Option[AccountRole] = None,
      active: Boolean = true
  ): (AccountId, AccountRef) =
    acc(id) -> AccountRef(acc(id), AccountName.from(s"A$id").get, tpe, role, assets.map(ast), active)

  private val accounts: Map[AccountId, AccountRef] = Map(
    ref(MonoBlack, AccountType.Asset, List(Uah)),
    ref(Savings, AccountType.Asset, List(Uah)),
    ref(Groceries, AccountType.Expense),
    ref(BankFees, AccountType.Expense),
    ref(Unsorted, AccountType.Expense, role = Some(AccountRole.Unsorted))
  )

  private val cards      = lookup(1, LookupTarget.Account, None, exact("abc") -> MonoBlack)
  private val currencies = lookup(2, LookupTarget.Asset, None, exact("980") -> Uah, exact("840") -> Usd)
  private val mcc        = lookup(3, LookupTarget.Account, None, range("5411", "5411") -> Groceries, keyword("savings") -> Savings)
  private val lookups: Map[LookupId, Lookup] = List(cards, currencies, mcc).map(l => l.id -> l).toMap

  private val monoExtract = ExtractConfig(
    Some(ItemsPath.from("data.statementItem").get),
    None,
    None,
    None,
    List(
      field("card", "$.data.account", FieldType.Text),
      field("id", "id", FieldType.Text),
      field("time", "time", FieldType.DateTime, pattern("EpochSeconds")),
      field("amount", "amount", FieldType.Number, scaled(2)),
      field("currency", "currencyCode", FieldType.Text),
      field("mcc", "mcc", FieldType.Number),
      field("description", "description", FieldType.Text),
      field("fee", "commissionRate", FieldType.Number, scaled(2))
    )
  )

  private def monoBindings(
      account: AccountBinding = AccountBinding(Some(cards.id), Some(fn("card")), None),
      asset: Option[AssetBinding] = Some(AssetBinding(Some(currencies.id), Some(fn("currency")), None)),
      counterpart: Option[CounterpartBinding] = Some(CounterpartBinding(mcc.id, List(fn("mcc"), fn("description")))),
      fees: List[FeeBinding] = List(FeeBinding(fn("fee"), acc(BankFees)))
  ) = Bindings(
    account,
    fn("amount"),
    asset,
    fn("time"),
    Some(fn("description")),
    counterpart,
    fees,
    Nil
  )

  private def webhook(
      card: String = "abc",
      amount: Long = -81074,
      mcc: Long = 5411,
      description: String = "Сільпо",
      fee: Long = 0,
      currency: Long = 980
  ) =
    s"""{"type":"StatementItem","data":{"account":"$card","statementItem":{"id":"Zx1","time":1733822400,"amount":$amount,"currencyCode":$currency,"mcc":$mcc,"description":"$description","commissionRate":$fee}}}"""

  private def rows(payload: String, extract: ExtractConfig = monoExtract, format: MapperFormat = MapperFormat.Json) =
    PayloadExtraction.rows(format, extract, payload, Kyiv)

  private def mapped(row: Row, bindings: Bindings = monoBindings(), lookups: Map[LookupId, Lookup] = lookups) =
    Mapping.map(row, bindings, lookups, accounts, acc(Unsorted))

  private def drafted(outcome: RowOutcome): EntryDraft = outcome match {
    case RowOutcome.Drafted(d) => d
    case other                 => throw new IllegalStateException(s"Expected a draft, got $other")
  }

  private def lines(d: EntryDraft): List[(Long, Long, BigDecimal)] = d.postings.map(p => (p.account.toLong, p.asset.toLong, Amount.value(p.amount)))

  private def dec(s: String): BigDecimal = BigDecimal(s)

  private def first(r: Either[MapperSampleUnreadable, List[Row]]): Row = r.toOption.get.head

  private def number(row: Row, name: String): BigDecimal = row.values(fn(name)) match {
    case FieldValue.Number(v) => v
    case other                => throw new IllegalStateException(s"Not a number: $other")
  }

  private val genCell: Gen[Any, String] =
    Gen.listOfBounded(0, 6)(Gen.oneOf(Gen.alphaNumericChar, Gen.elements(' ', ',', ';', '"', '\n', '\r', 'ж', '\t'))).map(_.mkString)

  private val genRecords: Gen[Any, List[List[String]]] =
    Gen.listOfBounded(1, 6)(Gen.listOfBounded(2, 5)(genCell))

  def spec =
    suite("Imports engine")(
      suite("Lookup resolution")(
        test("first matching entry wins") {
          val l = lookup(9, LookupTarget.Account, None, keyword("сільпо") -> 1L, keyword("сіль") -> 2L)
          assertTrue(l.resolve(List(Some("Сільпо Київ"))) == Some(target(1)))
        },
        test("MCC first, then description, then default") {
          val l = lookup(9, LookupTarget.Account, Some(7L), range("5411", "5411") -> 1L, keyword("uber") -> 2L)
          assertTrue(
            l.resolve(List(Some("4121"), Some("Uber Trip"))) == Some(target(2)),
            l.resolve(List(Some("4121"), Some("Bolt"))) == Some(target(7)),
            l.resolve(List(Some("5411"), Some("Uber Trip"))) == Some(target(1))
          )
        },
        test("a number value in a range, exact matching ignores case and trims, empty values match nothing") {
          val plain = lookup(9, LookupTarget.Account, None, range("5811", "5814") -> 1L, exact("ABC") -> 2L)
          assertTrue(
            plain.resolve(List(Some("5812"))) == Some(target(1)),
            plain.resolve(List(Some(" abc "))) == Some(target(2)),
            plain.resolve(List(Some("5815"), Some("5.5"))) == None,
            plain.resolve(List(None, Some("  "))) == None
          )
        }
      ),
      suite("Extraction")(
        test("Monobank webhook item") {
          val row = first(rows(webhook()))
          assertTrue(
            row.problems.isEmpty,
            row.values(fn("card")) == FieldValue.Text("abc"),
            row.values(fn("id")) == FieldValue.Text("Zx1"),
            row.values(fn("time")) == FieldValue.Moment(Instant.parse("2024-12-10T09:20:00Z")),
            number(row, "amount") == dec("-810.74"),
            row.values(fn("currency")) == FieldValue.Text("980"),
            number(row, "mcc") == dec("5411"),
            row.values(fn("description")) == FieldValue.Text("Сільпо"),
            number(row, "fee") == dec("0")
          )
        },
        test("CSV with a header and a comma decimal") {
          val extract = ExtractConfig(
            None,
            Some(Delimiter.Semicolon),
            Some(true),
            Some(0),
            List(
              field("amount", "Сума", FieldType.Number, Transform.Plain.copy(decimalComma = true)),
              field("date", "Дата", FieldType.DateTime, pattern("dd.MM.yyyy HH:mm"))
            )
          )
          val row = first(rows("Дата;Сума\n10.12.2026 14:05;\"-1 250,50\"", extract, MapperFormat.Csv))
          assertTrue(
            number(row, "amount") == dec("-1250.50"),
            row.values(fn("date")) == FieldValue.Moment(java.time.LocalDateTime.of(2026, 12, 10, 14, 5).atZone(Kyiv).toInstant)
          )
        },
        test("an unreadable value is a problem of its row and the others are extracted") {
          val payload = s"""{"data":{"statementItem":[${"""{"id":"a","amount":"abc"}"""},${"""{"id":"b","amount":"500"}"""}]}}"""
          val extract = ExtractConfig(
            Some(ItemsPath.from("data.statementItem").get),
            None,
            None,
            None,
            List(field("id", "id", FieldType.Text), field("amount", "amount", FieldType.Number))
          )
          val all = rows(payload, extract).toOption.get
          assertTrue(
            all.size == 2,
            all(0).problems == List(ExtractProblem(fn("amount"), ProblemReason.NotNumber)),
            all(0).values.contains(fn("id")),
            all(1).problems.isEmpty,
            number(all(1), "amount") == dec("500")
          )
        },
        test("not JSON, a missing items path and a path to a scalar fail the payload") {
          assertTrue(
            rows("<html>").isLeft,
            rows("""{"data":{}}""").isLeft,
            rows("""{"data":{"statementItem":5}}""").isLeft,
            rows("""{"data":{"statementItem":{"id":"x"}}}""").toOption.exists(_.size == 1)
          )
        },
        test("a CSV column missing from the header fails the payload; a column number works without a header") {
          val byName   = ExtractConfig(None, Some(Delimiter.Comma), Some(true), Some(0), List(field("a", "Missing", FieldType.Text)))
          val byNumber = ExtractConfig(None, Some(Delimiter.Comma), Some(false), Some(1), List(field("a", "2", FieldType.Number)))
          assertTrue(
            rows("x,y\n1,2", byName, MapperFormat.Csv).isLeft,
            rows("skipped\n1,2\n3,4\n\n", byNumber, MapperFormat.Csv).toOption.exists(_.map(number(_, "a")) == List(dec("2"), dec("4")))
          )
        },
        test("dates: ISO with an offset, a local ISO in the wallet's zone, a pattern without time, a number with too many digits") {
          val extract = ExtractConfig(
            Some(ItemsPath.from("").get),
            None,
            None,
            None,
            List(
              field("a", "a", FieldType.DateTime, pattern("Iso")),
              field("b", "b", FieldType.DateTime, pattern("Iso")),
              field("c", "c", FieldType.DateTime, pattern("dd.MM.yyyy")),
              field("n", "n", FieldType.Number)
            )
          )
          val row = first(rows(
            """{"a":"2026-12-10T10:00:00+02:00","b":"2026-12-10T10:00:00","c":"10.12.2026","n":"1234567890123456789012345678901234567890"}""",
            extract
          ))
          assertTrue(
            row.values(fn("a")) == FieldValue.Moment(Instant.parse("2026-12-10T08:00:00Z")),
            row.values(fn("b")) == FieldValue.Moment(Instant.parse("2026-12-10T08:00:00Z")),
            row.values(fn("c")) == FieldValue.Moment(java.time.LocalDate.of(2026, 12, 10).atStartOfDay(Kyiv).toInstant),
            row.problems == List(ExtractProblem(fn("n"), ProblemReason.TooPrecise))
          )
        },
        test("ISO also reads a zoned date-time") {
          val extract = ExtractConfig(Some(ItemsPath.from("").get), None, None, None, List(field("a", "a", FieldType.DateTime)))
          val row     = first(rows("""{"a":"2026-12-10T14:05:00+02:00[Europe/Kyiv]"}""", extract))
          assertTrue(row.values(fn("a")) == FieldValue.Moment(Instant.parse("2026-12-10T12:05:00Z")))
        },
        test("CSV skipRows counts physical lines, blank lines included, before blank lines are dropped") {
          val extract = ExtractConfig(None, Some(Delimiter.Comma), Some(true), Some(2), List(field("a", "a", FieldType.Number)))
          val result  = rows("note\n\na\n1\n2", extract, MapperFormat.Csv)
          assertTrue(result.toOption.exists(_.map(number(_, "a")) == List(dec("1"), dec("2"))))
        },
        test("a whitespace-only CSV line is ignored, not a record") {
          val extract = ExtractConfig(None, Some(Delimiter.Comma), Some(true), Some(0), List(field("a", "a", FieldType.Number)))
          val result  = rows("a\n1\n   \n\t\n2\n", extract, MapperFormat.Csv)
          assertTrue(result.toOption.exists(_.map(number(_, "a")) == List(dec("1"), dec("2"))))
        },
        test("an unclosed quote makes the CSV sample unreadable") {
          val extract = ExtractConfig(None, Some(Delimiter.Comma), Some(true), Some(0), List(field("a", "a", FieldType.Text)))
          val result  = rows("a\n\"open,1\n2", extract, MapperFormat.Csv)
          assertTrue(result.isLeft, Csv.read("\"x", ',').isLeft)
        },
        test("JSON paths: keys, indexes, the root prefix; malformed paths are refused") {
          val root = Node.Obj(Map("a" -> Node.Obj(Map("b" -> Node.Arr(List(Node.Str("x"), Node.Str("y")))))))
          assertTrue(
            JsonPath.parse("a.b[1]").flatMap(_.get(root, root)) == Some(Node.Str("y")),
            JsonPath.parse("$.a.b[0]").flatMap(_.get(root, Node.Null)) == Some(Node.Str("x")),
            JsonPath.parse("").exists(_.segments.isEmpty),
            JsonPath.parse("a..b").isEmpty,
            JsonPath.parse("a[x]").isEmpty,
            JsonPath.parse("a[1").isEmpty,
            JsonPath.parse(".a").isEmpty
          )
        }
      ),
      suite("Mapping")(
        test("grocery spending by MCC") {
          val d = drafted(mapped(first(rows(webhook()))))
          assertTrue(
            d.kind == EntryKind.Spending,
            d.datetime == Instant.parse("2024-12-10T09:20:00Z"),
            d.description.map(EntryDescription.value).contains("Сільпо"),
            lines(d) == List((MonoBlack, Uah, dec("-810.74")), (Groceries, Uah, dec("810.74")))
          )
        },
        test("an unknown counterpart posts to Unsorted") {
          val d = drafted(mapped(first(rows(webhook(amount = -50000, mcc = 4829, description = "Переказ на картку")))))
          assertTrue(d.kind == EntryKind.Spending, lines(d) == List((MonoBlack, Uah, dec("-500")), (Unsorted, Uah, dec("500"))))
        },
        test("a fee is charged on top in the same entry") {
          val d = drafted(mapped(first(rows(webhook(amount = -100000, fee = 500)))))
          assertTrue(
            lines(d) == List((MonoBlack, Uah, dec("-1000")), (Groceries, Uah, dec("1000")), (MonoBlack, Uah, dec("-5")), (BankFees, Uah, dec("5")))
          )
        },
        test("an unknown card is skipped") {
          assertTrue(mapped(first(rows(webhook(card = "xyz")))) == RowOutcome.Skipped(SkipReason.AccountUnresolved(Some("xyz"))))
        },
        test("the asset comes from the account when there is no binding") {
          val d = drafted(mapped(first(rows(webhook(currency = 840))), monoBindings(asset = None)))
          assertTrue(d.postings.forall(_.asset == ast(Uah)))
        },
        test("an account that supports any asset needs one to be resolved") {
          val any = accounts + ref(MonoBlack, AccountType.Asset)
          val out = Mapping.map(first(rows(webhook())), monoBindings(asset = None), lookups, any, acc(Unsorted))
          assertTrue(out == RowOutcome.Skipped(SkipReason.AssetUnresolved))
        },
        test("a zero amount, a missing value and an unreadable bound field skip the row") {
          val missing = ExtractConfig(
            monoExtract.itemsPath,
            None,
            None,
            None,
            monoExtract.fields.filterNot(_.name == fn("time")) :+ field("time", "nothing", FieldType.DateTime, pattern("Iso"))
          )
          assertTrue(
            mapped(first(rows(webhook(amount = 0)))) == RowOutcome.Skipped(SkipReason.ZeroAmount),
            mapped(first(rows(webhook(), missing))) == RowOutcome.Skipped(SkipReason.MissingValue("datetime")),
            mapped(first(rows(webhook().replace("-81074", "\"abc\"")))) == RowOutcome.Skipped(SkipReason.FieldProblem(fn("amount")))
          )
        },
        test("a counterpart equal to the account is Unsorted; an account counterpart makes a transfer; a positive amount is income") {
          val toSelf    = lookup(4, LookupTarget.Account, Some(MonoBlack))
          val toSavings = lookup(5, LookupTarget.Account, Some(Savings))
          val self      = mapped(
            first(rows(webhook())),
            monoBindings(counterpart = Some(CounterpartBinding(toSelf.id, List(fn("mcc"))))),
            lookups + (toSelf.id -> toSelf)
          )
          val transfer = mapped(
            first(rows(webhook())),
            monoBindings(counterpart = Some(CounterpartBinding(toSavings.id, List(fn("mcc"))))),
            lookups + (toSavings.id -> toSavings)
          )
          val income = mapped(first(rows(webhook(amount = 100000))), monoBindings(counterpart = None))
          assertTrue(
            lines(drafted(self)).map(_._1) == List(MonoBlack, Unsorted),
            drafted(transfer).kind == EntryKind.Transfer,
            drafted(income).kind == EntryKind.Income,
            lines(drafted(income)) == List((MonoBlack, Uah, dec("1000")), (Unsorted, Uah, dec("-1000")))
          )
        },
        test("tags come from fields, and a tag whose field is absent is left out") {
          import online.walletstate.common.values.Tags.toList
          val bindings =
            monoBindings().copy(tags = List(TagBinding(TagKey.from("shop").get, fn("description")), TagBinding(TagKey.from("note").get, fn("id"))))
          val tagged = drafted(mapped(first(rows(webhook())), bindings)).tags.toList
          assertTrue(tagged.map(t => (TagKey.value(t.key), t.value.toString)).toSet == Set(("shop", "Сільпо"), ("note", "Zx1")))
        }
      ),
      suite("Properties")(
        test("a CSV table survives write and read") {
          check(genRecords, Gen.elements(',', ';', '\t')) { (records, delimiter) =>
            assertTrue(Csv.read(Csv.write(records, delimiter), delimiter) == Right(records))
          }
        },
        test("scale divides by a power of ten exactly") {
          check(Gen.long(-1000000000000L, 1000000000000L), Gen.int(0, 18)) { (n, scale) =>
            val parsed = Extraction.number(n.toString, Transform.Plain.copy(scale = scale))
            assertTrue(parsed == Right(BigDecimal(java.math.BigDecimal.valueOf(n).movePointLeft(scale))))
          }
        },
        test("every draft balances per asset") {
          check(Gen.long(-100000000L, 100000000L).filter(_ != 0L), Gen.long(-1000000L, 1000000L), Gen.elements(5411L, 4829L, 1L)) {
            (amount, fee, code) =>
              val out = mapped(first(rows(webhook(amount = amount, fee = fee, mcc = code))))
              out match {
                case RowOutcome.Drafted(d) =>
                  val sums = d.postings.groupMapReduce(_.asset)(p => Amount.value(p.amount).bigDecimal)(_.add(_))
                  assertTrue(sums.values.forall(_.signum == 0))
                case _ => assertTrue(false)
              }
          }
        }
      )
    )
}
