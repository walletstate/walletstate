package online.walletstate.dashboards

import online.walletstate.common.ids.WalletId
import online.walletstate.common.validation.{FieldViolation, Rule}
import online.walletstate.dashboards.db.StoredCardCodec.given
import online.walletstate.dashboards.domain.*
import online.walletstate.dashboards.http.*
import online.walletstate.dashboards.http.CardContentBody.*
import online.walletstate.wallets.api.{AccountId, AssetId, FolderId, LedgerFilterQuery, PriceScope, SeriesStep, SubjectId}
import zio.json.*
import zio.schema.Schema
import zio.schema.codec.JsonCodec
import zio.test.*

object DashboardDomainSpec extends ZIOSpecDefault {

  private def account(n: Long): AccountId = AccountId.fromLong(n)
  private def folder(n: Long): FolderId   = FolderId.fromLong(n)
  private def asset(n: Long): AssetId     = AssetId.fromLong(n)

  private def netWorth(currencies: List[AssetId] = Nil): CardContentBody =
    NetWorthBody(RequiredList.of(Nil), RequiredList.of(Nil), RequiredList.of(currencies), None)

  private def card(width: Int = 4, content: CardContentBody = netWorth(), title: Option[String] = None, height: Int = 2) =
    CardBody(title, width, height, content)

  private def failures(body: CreateDashboardBody): List[FieldViolation] =
    DashboardsValidation.create.run(body).toEither.left.toOption.toList.flatMap(_.toList)

  private def violations(body: CreateDashboardBody): List[String] = failures(body).map(_.field)

  private def filterBody(
      period: Option[String] = Some("this-month"),
      from: Option[String] = None,
      to: Option[String] = None,
      q: Option[String] = None,
      kind: RequiredList[String] = RequiredList.of(Nil),
      account: RequiredList[String] = RequiredList.of(Nil),
      category: RequiredList[String] = RequiredList.of(Nil),
      tag: RequiredList[String] = RequiredList.of(Nil),
      amountMin: Option[String] = None,
      amountMax: Option[String] = None
  ): LedgerFilterBody =
    LedgerFilterBody(
      q,
      period,
      from,
      to,
      kind,
      account,
      category,
      RequiredList.of(Nil),
      RequiredList.of(Nil),
      RequiredList.of(Nil),
      tag,
      amountMin,
      amountMax
    )

  private def incomeExpenses(filter: LedgerFilterBody): CardContentBody = IncomeExpensesBody(filter, Comparison.Previous, None, None)

  private def top(filter: LedgerFilterBody = filterBody(), limit: Int = 5, view: Option[TopView] = None): CardContentBody =
    TopCategoriesBody(filter, CardSide.Expenses, CardGrouping.Categories, limit, None, view, None)

  private def ratio(
      part: RatioPartBody = RatioPartBody(RatioShow.Expenses, filterBody(period = None), None),
      whole: RatioWholeBody = RatioWholeBody(CardSide.Income, filterBody(period = None), None),
      goal: Option[RatioGoal] = None,
      period: Option[String] = Some("last-12-months")
  ): CardContentBody = RatioBody(part, whole, None, goal, period, None, None, None, None)

  private def stored(filter: LedgerFilterBody): Either[Any, LedgerFilterQuery] =
    DashboardsValidation.create
      .run(CreateDashboardBody("Огляд", List(card(content = incomeExpenses(filter)))))
      .toEither
      .map(_.cards.head.content)
      .flatMap {
        case CardContent.IncomeExpenses(f, _, _, _) => Right(f)
        case other                                  => Left(other)
      }

  private def dashboard(n: Long, idx: Int): Dashboard =
    Dashboard(DashboardId.fromLong(n), WalletId.fromLong(1L), DashboardName.from(s"D$n").get, idx, 1, Nil)

  def trend(
      period: Option[String] = Some("last-12-months"),
      from: Option[String] = None,
      to: Option[String] = None,
      step: Option[String] = None,
      accounts: RequiredList[AccountId] = RequiredList.of(Nil),
      folders: RequiredList[FolderId] = RequiredList.of(Nil)
  ): CardContentBody                  = NetWorthTrendBody(accounts, folders, period, from, to, step, None, None, None)
  def found(content: CardContentBody) = violations(CreateDashboardBody("Огляд", List(card(content = content))))
  def saved(content: CardContentBody) =
    DashboardsValidation.create.run(CreateDashboardBody("Огляд", List(card(content = content)))).toEither.map(_.cards.head.content)

  def spec = suite("Dashboard domain")(
    suite("validation")(
      test("Invalid fields are reported together") {
        val body = CreateDashboardBody(" ", List(card(), card(), card(width = 5)))
        assertTrue(violations(body) == List("name", "cards[2].width"))
      },
      test("Too many currencies") {
        val body = CreateDashboardBody("Огляд", List(card(content = netWorth(List(1L, 2L, 3L, 4L).map(asset)))))
        assertTrue(violations(body) == List("cards[0].content.currencies"))
      },
      test("every violation of a card is named under its path") {
        val tooMany = (1L to 51L).toList
        val body    = CreateDashboardBody(
          "x" * 65,
          List(
            card(
              title = Some(" "),
              height = 7,
              content = BalancesBody(RequiredList.of(tooMany.map(account)), RequiredList.of(List(folder(1), folder(1))), None)
            ),
            card(content = netWorth(List(asset(1), asset(1))))
          )
        )
        assertTrue(
          violations(body) == List(
            "name",
            "cards[0].title",
            "cards[0].height",
            "cards[0].content.accounts",
            "cards[0].content.folders[1]",
            "cards[1].content.currencies[1]"
          )
        )
      },
      test("at most 40 cards, widths 3, 4, 6, 8 and 12, heights 1 to 6") {
        val many = CreateDashboardBody("Огляд", List.fill(41)(card()))
        val ok   = CreateDashboardBody("Огляд", List(3, 4, 6, 8, 12).map(card(_)) ++ (1 to 6).map(h => card(height = h)))
        assertTrue(violations(many) == List("cards"), violations(ok).isEmpty)
      },
      test("a valid body becomes a dashboard in the given order and the name and title are trimmed") {
        val body   = CreateDashboardBody("  Огляд ", List(card(title = Some(" Банки ")), card(width = 12)))
        val result = DashboardsValidation.create.run(body).toEither
        assertTrue(
          result.map(_.name.value) == Right("Огляд"),
          result.map(_.cards.map(c => c.title.map(_.value))) == Right(List(Some("Банки"), None)),
          result.map(_.cards.map(c => c.width.value)) == Right(List(4, 12))
        )
      }
    ),
    suite("chart cards")(
      test("Chart without a period") {
        assertTrue(
          found(trend(period = None, step = Some("decade"))) == List("cards[0].content.period", "cards[0].content.step"),
          found(trend(period = None, from = Some("2026-01-01"))).isEmpty,
          found(trend(period = None, to = Some("2026-01-01"))).isEmpty
        )
      },
      test("Omitted lists of a chart") {
        assertTrue(
          found(trend(accounts = RequiredList.omitted, folders = RequiredList.omitted)) ==
            List("cards[0].content.accounts", "cards[0].content.folders")
        )
      },
      test("A period of a chart follows the rules of the ledger filter") {
        assertTrue(
          found(trend(period = Some("next-decade"))) == List("cards[0].content.period"),
          found(trend(from = Some("2026-01-01"))) == List("cards[0].content.from"),
          found(trend(period = None, from = Some("2026-02-01"), to = Some("2026-01-01"))) == List("cards[0].content.to"),
          found(trend(accounts = RequiredList.of(List(1L, 1L).map(account)))) == List("cards[0].content.accounts[1]")
        )
      },
      test("The period and the step of a chart are stored normalised") {
        assertTrue(
          saved(trend(period = None, from = Some(" 2026-01-01"), step = Some("month"))) ==
            Right(CardContent.NetWorthTrend(Nil, Nil, None, Some("2026-01-01"), None, Some(SeriesStep.Month), None, None, None)),
          saved(trend(step = None)) == Right(CardContent.NetWorthTrend(Nil, Nil, Some("last-12-months"), None, None, None, None, None, None))
        )
      },
      test("Bars of income and expenses need a filter with a period and know their step") {
        def bars(filter: LedgerFilterBody, step: Option[String] = None) = IncomeExpensesTrendBody(filter, TrendShow.Both, step, None, None)
        assertTrue(
          found(bars(filterBody(period = None))) == List("cards[0].content.filter.period"),
          found(bars(filterBody(), Some("decade"))) == List("cards[0].content.step"),
          found(bars(filterBody(account = RequiredList.omitted))) == List("cards[0].content.filter.account"),
          found(bars(filterBody(period = Some("last-12-months")), Some("quarter"))).isEmpty
        )
      },
      test("Unknown price source") {
        def figure(prices: Option[String]) = NetWorthBody(RequiredList.of(Nil), RequiredList.of(Nil), RequiredList.of(Nil), prices)
        def line(prices: Option[String])   =
          NetWorthTrendBody(RequiredList.of(Nil), RequiredList.of(Nil), Some("this-year"), None, None, None, None, prices, None)
        assertTrue(
          found(line(Some("Manual"))) == List("cards[0].content.prices"),
          found(figure(Some("market"))) == List("cards[0].content.prices"),
          found(NetWorthTrendBody(RequiredList.of(Nil), RequiredList.of(Nil), None, None, None, None, None, Some("Manual"), None)) ==
            List("cards[0].content.period", "cards[0].content.prices"),
          saved(figure(Some("Market"))) == Right(CardContent.NetWorth(Nil, Nil, Nil, Some(PriceScope.Market))),
          saved(line(Some("All"))) ==
            Right(CardContent.NetWorthTrend(Nil, Nil, Some("this-year"), None, None, None, None, Some(PriceScope.All), None))
        )
      },
      test("Unknown grouping") {
        val codec = JsonCodec.jsonCodec(Schema[CardContentBody])
        val json  = """{"type":"Allocation","accounts":[],"folders":[],"groupBy":"Types"}"""
        assertTrue(
          codec.decodeJson(json) ==
            Right(AllocationBody(RequiredList.of(Nil), RequiredList.of(Nil), AllocationGrouping.Types, None, None)),
          codec.decodeJson(json.replace("Types", "Colours")).isLeft,
          codec.decodeJson(json.replace(""","groupBy":"Types"""", "")).isLeft
        )
      },
      test("Allocation without folders") {
        def body(folders: RequiredList[FolderId], accounts: List[AccountId] = Nil, prices: Option[String] = None) =
          AllocationBody(RequiredList.of(accounts), folders, AllocationGrouping.Accounts, Some(asset(3)), prices)
        assertTrue(
          failures(CreateDashboardBody("Огляд", List(card(content = body(RequiredList.omitted))))) ==
            List(FieldViolation("cards[0].content.folders", Rule.Required)),
          found(body(RequiredList.of(Nil), List(account(1), account(1)), Some("Manual"))) ==
            List("cards[0].content.accounts[1]", "cards[0].content.prices"),
          saved(body(RequiredList.of(List(folder(2))), List(account(1)), Some("Market"))) ==
            Right(CardContent.Allocation(List(account(1)), List(folder(2)), AllocationGrouping.Accounts, Some(asset(3)), Some(PriceScope.Market)))
        )
      },
      test("Unknown side of a chart") {
        val codec = JsonCodec.jsonCodec(Schema[CardContentBody])
        val json  = """{"type":"IncomeExpensesTrend","filter":{"period":"this-month","kind":[]},"show":"Profit","step":null,"currency":null}"""
        assertTrue(codec.decodeJson(json).isLeft)
      },
      test("A currency of a card is not checked against the wallet") {
        val sums = IncomeExpensesBody(filterBody(), Comparison.Previous, Some(asset(99)), None)
        assertTrue(saved(sums) == Right(CardContent.IncomeExpenses(
          saved(sums).toOption.collect { case CardContent.IncomeExpenses(f, _, _, _) => f }.get,
          Comparison.Previous,
          Some(asset(99)),
          None
        )))
      }
    ),
    suite("filter of a card")(
      test("Invalid filter") {
        val filter = filterBody(from = Some("2026-11-01"), amountMin = Some("-5"))
        val body   = CreateDashboardBody("Огляд", List(card(content = incomeExpenses(filter))))
        assertTrue(violations(body) == List("cards[0].content.filter.from", "cards[0].content.filter.amountMin"))
      },
      test("Omitted list") {
        val body = CreateDashboardBody("Огляд", List(card(content = incomeExpenses(filterBody(account = RequiredList.omitted)))))
        val all  = CreateDashboardBody(
          "Огляд",
          List(card(content = top(filterBody(kind = RequiredList.omitted, category = RequiredList.omitted, tag = RequiredList.omitted))))
        )
        assertTrue(
          violations(body) == List("cards[0].content.filter.account"),
          violations(all) == List("cards[0].content.filter.kind", "cards[0].content.filter.category", "cards[0].content.filter.tag")
        )
      },
      test("No period") {
        val body = CreateDashboardBody("Огляд", List(card(content = incomeExpenses(filterBody(period = None)))))
        val open = CreateDashboardBody("Огляд", List(card(content = incomeExpenses(filterBody(period = None, from = Some("2026-01-01"))))))
        assertTrue(violations(body) == List("cards[0].content.filter.period"), violations(open).isEmpty)
      },
      test("Entries of all dates") {
        val none = CreateDashboardBody("Огляд", List(card(content = EntriesBody(filterBody(period = None), 5, None))))
        val bad  = CreateDashboardBody("Огляд", List(card(content = EntriesBody(filterBody(period = None, tag = RequiredList.omitted), 21, None))))
        assertTrue(violations(none).isEmpty, violations(bad) == List("cards[0].content.filter.tag", "cards[0].content.limit"))
      },
      test("Limit out of range") {
        def limits(n: Int) = violations(CreateDashboardBody("Огляд", List(card(content = top(limit = n)))))
        assertTrue(
          limits(11) == List("cards[0].content.limit"),
          limits(2) == List("cards[0].content.limit"),
          limits(3).isEmpty,
          limits(10).isEmpty
        )
      },
      test("Too many slices") {
        def limits(n: Int, view: TopView) = failures(CreateDashboardBody("Огляд", List(card(content = top(limit = n, view = Some(view))))))
        assertTrue(
          limits(9, TopView.Pie) == List(FieldViolation("cards[0].content.limit", Rule.Max(8))),
          limits(11, TopView.Pie) == List(FieldViolation("cards[0].content.limit", Rule.Max(8))),
          limits(8, TopView.Pie).isEmpty,
          limits(10, TopView.Bars).isEmpty
        )
      },
      test("Two levels in a list: folders and their categories are taken only as a pie") {
        def found(view: Option[TopView]) = {
          val content = TopCategoriesBody(filterBody(), CardSide.Expenses, CardGrouping.FoldersAndCategories, 8, None, view, None)
          failures(CreateDashboardBody("Огляд", List(card(content = content))))
        }
        val refused = List(FieldViolation("cards[0].content.groupBy", Rule.OneOf(List("Categories", "Folders"))))
        assertTrue(found(None) == refused, found(Some(TopView.Bars)) == refused, found(Some(TopView.Pie)).isEmpty)
      },
      test("the filter and the limit are reported together under their paths") {
        val body = CreateDashboardBody("Огляд", List(card(content = top(filterBody(period = None, kind = RequiredList.omitted), limit = 1))))
        assertTrue(
          violations(body) == List("cards[0].content.filter.kind", "cards[0].content.filter.period", "cards[0].content.limit")
        )
      },
      test("the filter is stored normalised: trimmed, without repeats, ids and period in their canonical text") {
        val filter = filterBody(
          q = Some("  кафе "),
          period = None,
          from = Some(" 2026-11-01"),
          to = Some("2026-11-30 "),
          kind = RequiredList.of(List("Spending", " Spending", "Income")),
          account = RequiredList.of(List("007", "7", " 8 ")),
          category = RequiredList.of(List("9", "9")),
          tag = RequiredList.of(List("trip=lviv", " trip = lviv", "work")),
          amountMin = Some(" 5.50 ")
        )
        assertTrue(
          stored(filter) == Right(
            LedgerFilterQuery(
              Some("кафе"),
              None,
              Some("2026-11-01"),
              Some("2026-11-30"),
              List("Spending", "Income"),
              List("7", "8"),
              List("9"),
              Nil,
              Nil,
              Nil,
              List("trip=lviv", "work"),
              Some("5.50"),
              None
            )
          )
        )
      },
      test("a relative period is stored as written") {
        assertTrue(stored(filterBody(period = Some("last-month"))).map(f => (f.period, f.from, f.to)) == Right((Some("last-month"), None, None)))
      }
    ),
    suite("upcoming payments")(
      test("Days that are not offered") {
        def found(days: Int, limit: Int) =
          violations(
            CreateDashboardBody("Огляд", List(card(content = UpcomingPaymentsBody(RequiredList.of(Nil), RequiredList.of(Nil), days, limit))))
          )
        assertTrue(
          found(45, 2) == List("cards[0].content.days", "cards[0].content.limit"),
          found(90, 21) == List("cards[0].content.limit"),
          List(30, 90, 180, 365).forall(found(_, 3).isEmpty)
        )
      },
      test("Omitted subjects") {
        val twice = RequiredList.of(List(SubjectId.fromLong(1), SubjectId.fromLong(1)))
        assertTrue(
          violations(CreateDashboardBody(
            "Огляд",
            List(card(content = UpcomingPaymentsBody(folders = RequiredList.of(Nil), days = 90, limit = 5)))
          )) ==
            List("cards[0].content.subjects"),
          violations(CreateDashboardBody("Огляд", List(card(content = UpcomingPaymentsBody(twice, RequiredList.omitted, 90, 5))))) ==
            List("cards[0].content.subjects[1]", "cards[0].content.folders")
        )
      }
    ),
    suite("JSON")(
      test("every card type survives a round trip") {
        val cards = List(
          Card(
            None,
            CardWidth.from(4).get,
            CardHeight.from(2).get,
            CardContent.NetWorth(List(account(1)), List(folder(2)), List(asset(3), asset(4)), Some(PriceScope.Market))
          ),
          Card(
            CardTitle.from("Баланси"),
            CardWidth.from(12).get,
            CardHeight.from(6).get,
            CardContent.Balances(Nil, List(folder(5)), Some(asset(6)))
          ),
          Card(None, CardWidth.from(3).get, CardHeight.from(1).get, CardContent.Balances(List(account(7)), Nil, None))
        )
        val codec = JsonCodec.jsonCodec(Schema[List[Card]])
        assertTrue(codec.decodeJson(codec.encodeJson(cards, None).toString) == Right(cards))
      },
      test("Two levels in a flow") {
        val flow = MoneyFlowBody(filterBody(), CardGrouping.FoldersAndCategories, 11, None, None)
        assertTrue(
          violations(CreateDashboardBody("Огляд", List(card(content = flow)))) ==
            List("cards[0].content.groupBy", "cards[0].content.limit")
        )
      },
      test("Flow without a period") {
        val flow = MoneyFlowBody(filterBody(period = None), CardGrouping.Folders, 5, None, None)
        assertTrue(violations(CreateDashboardBody("Огляд", List(card(content = flow)))) == List("cards[0].content.filter.period"))
      },
      test("Period inside a sum") {
        val part  = RatioPartBody(RatioShow.Expenses, filterBody(), None)
        val whole = RatioWholeBody(CardSide.Income, filterBody(period = None, amountMin = Some("-5")), None)
        val found = failures(CreateDashboardBody("Огляд", List(card(content = ratio(part = part, whole = whole, period = Some("this-year"))))))
        assertTrue(
          found.map(_.field) == List("cards[0].content.part.filter.period", "cards[0].content.whole.filter.amountMin"),
          found.head.rule == Rule.Conflicts("period")
        )
      },
      test("Dates inside a sum conflict with the period of the card too") {
        val whole = RatioWholeBody(CardSide.Income, filterBody(period = None, from = Some("2026-01-01"), to = Some("2026-02-01")), None)
        assertTrue(
          violations(CreateDashboardBody("Огляд", List(card(content = ratio(whole = whole))))) ==
            List("cards[0].content.whole.filter.from", "cards[0].content.whole.filter.to")
        )
      },
      test("Ratio without a period") {
        val found = failures(CreateDashboardBody("Огляд", List(card(content = ratio(period = None)))))
        assertTrue(found == List(FieldViolation("cards[0].content.period", Rule.Required)))
      },
      test("Goal out of range") {
        val whole                = RatioWholeBody(CardSide.Income, filterBody(period = None), Some("я" * 65))
        def fields(percent: Int) =
          violations(CreateDashboardBody("Огляд", List(card(content = ratio(whole = whole, goal = Some(RatioGoal(GoalKind.AtMost, percent)))))))
        assertTrue(
          fields(0) == List("cards[0].content.whole.name", "cards[0].content.goal.percent"),
          fields(1001) == fields(0),
          fields(1000) == List("cards[0].content.whole.name")
        )
      },
      test("the ratio card is pinned: literal stored JSON decodes and encodes to itself") {
        val codec  = summon[zio.json.JsonCodec[List[StoredCard]]]
        val filter =
          """{"q":null,"period":null,"from":null,"to":null,"kind":[],"account":[],"category":[],"asset":[],"subject":["7"],"folder":[],"tag":[],"amountMin":null,"amountMax":null}"""
        val stored =
          s"""[{"title":"Покриття","width":4,"height":4,"content":{"type":"Ratio","part":{"show":"Result","filter":$filter,"name":"Пасивний дохід"},"whole":{"show":"Expenses","filter":$filter,"name":null},"withoutPartSubjects":true,"goal":{"kind":"AtLeast","percent":50},"period":"last-12-months","from":null,"to":null,"currency":"3","ownPeriod":true}},""" +
            s"""{"title":null,"width":4,"height":4,"content":{"type":"Ratio","part":{"show":"Expenses","filter":$filter,"name":null},"whole":{"show":"Income","filter":$filter,"name":null},"withoutPartSubjects":null,"goal":null,"period":null,"from":"2026-01-01","to":null,"currency":null,"ownPeriod":null}}]"""
        val read = codec.decodeJson(stored)
        assertTrue(
          read.map(_.collect { case StoredCard.Readable(c) => c.content }.size) == Right(2),
          read.map(cards => codec.encodeJson(cards, None).toString) == Right(stored)
        )
      },
      test("the money flow card is pinned: literal stored JSON decodes and encodes to itself") {
        val codec  = summon[zio.json.JsonCodec[List[StoredCard]]]
        val filter =
          """{"q":null,"period":"this-month","from":null,"to":null,"kind":[],"account":["1"],"category":[],"asset":[],"subject":[],"folder":[],"tag":[],"amountMin":null,"amountMax":null}"""
        val stored =
          s"""[{"title":"Рух коштів","width":8,"height":6,"content":{"type":"MoneyFlow","filter":$filter,"groupBy":"Folders","limit":5,"currency":null,"ownPeriod":null}},""" +
            s"""{"title":null,"width":12,"height":6,"content":{"type":"MoneyFlow","filter":$filter,"groupBy":"Categories","limit":10,"currency":"3","ownPeriod":true}}]"""
        val read = codec.decodeJson(stored)
        assertTrue(
          read.map(_.collect { case StoredCard.Readable(c) => c.content }.size) == Right(2),
          read.map(cards => codec.encodeJson(cards, None).toString) == Right(stored)
        )
      },
      test("the stored form is pinned: literal stored JSON (absent title and currency are stored as null) decodes and encodes to itself") {
        val codec  = JsonCodec.jsonCodec(Schema[List[Card]])
        val stored = List(
          """[{"title":"Чиста вартість","width":4,"height":2,"content":{"type":"NetWorth","accounts":["1"],"folders":["2"],"currencies":["3","4"],"prices":"Market"}}]""",
          """[{"title":"Баланси","width":12,"height":6,"content":{"type":"Balances","accounts":[],"folders":["5"],"currency":"6"}}]""",
          """[{"title":null,"width":3,"height":1,"content":{"type":"NetWorth","accounts":[],"folders":[],"currencies":[],"prices":null}}]""",
          """[{"title":null,"width":6,"height":3,"content":{"type":"Balances","accounts":["7"],"folders":[],"currency":null}}]"""
        )
        val roundTrips = stored.map(json => codec.decodeJson(json).map(cards => codec.encodeJson(cards, None).toString))
        assertTrue(roundTrips == stored.map(Right(_)))
      },
      test("each stored card is read on its own: a readable one is written as before, the others keep their whole JSON") {
        val codec    = summon[zio.json.JsonCodec[List[StoredCard]]]
        val readable = """{"title":"Баланси","width":12,"height":6,"content":{"type":"Balances","accounts":[],"folders":["5"],"currency":"6"}}"""
        val others   = List(
          """{"title":null,"width":4,"height":2,"content":{"type":"Sparkline","series":[1,2.50]}}""" -> Some("Sparkline"),
          """{"title":null,"width":4,"height":2,"content":{"type":"Allocation","accounts":[],"folders":[],"groupBy":"Colours"}}""" ->
            Some("Allocation"),
          """{"title":null,"width":4,"height":2,"content":{"type":"Unsupported","place":0,"storedType":"NetWorth"}}""" -> Some("Unsupported"),
          """{"title":null,"width":4,"height":2,"content":{"series":[]}}"""                                            -> None,
          """{"title":null,"width":4,"height":2,"content":7}"""                                                        -> None
        )
        val stored = s"[${(readable :: others.map(_._1)).mkString(",")}]"
        val read   = codec.decodeJson(stored)
        assertTrue(
          read.map(_.map {
            case StoredCard.Readable(_)                  => None
            case StoredCard.Unreadable(_, storedType, _) => Some(storedType)
          }) == Right(None :: others.map((_, storedType) => Some(storedType))),
          read.map(cards => codec.encodeJson(cards, None).toString) == Right(stored)
        )
      },
      test("every type a card may have is accepted back as it is stored") {
        val filter  = LedgerFilterQuery(None, Some("this-month"), None, None, Nil, Nil, Nil, Nil, Nil, Nil, Nil, None, None)
        val samples = List(
          CardContent.NetWorth(Nil, Nil, List(asset(3)), Some(PriceScope.Market)),
          CardContent.Balances(List(account(1)), List(folder(2)), None),
          CardContent.IncomeExpenses(filter, Comparison.Previous, None, Some(true)),
          CardContent.TopCategories(filter, CardSide.Expenses, CardGrouping.Categories, 5, None, Some(TopView.Pie), None),
          CardContent.Entries(filter.copy(period = None), 5, None),
          CardContent.Unsorted(),
          CardContent.UpcomingPayments(Nil, Nil, 90, 5),
          CardContent.NetWorthTrend(Nil, Nil, None, Some("2026-01-01"), None, Some(SeriesStep.Month), None, None, None),
          CardContent.IncomeExpensesTrend(filter, TrendShow.Both, None, None, Some(false)),
          CardContent.Allocation(Nil, Nil, AllocationGrouping.Types, None, None),
          CardContent.MoneyFlow(filter, CardGrouping.Folders, 5, None, None),
          CardContent.Ratio(
            RatioPart(RatioShow.Result, filter.copy(period = None), SumName.from("Пасивний дохід")),
            RatioWhole(CardSide.Expenses, filter.copy(period = None), None),
            Some(true),
            Some(RatioGoal(GoalKind.AtLeast, 50)),
            None,
            Some("2026-01-01"),
            None,
            None,
            None
          )
        )
        assertTrue(samples.flatMap(CardContent.typeOf).toSet == CardContent.types.toSet, samples.forall(DashboardsValidation.accepts))
      },
      test("a stored card without a valid frame fails, whatever its content is") {
        val codec  = summon[zio.json.JsonCodec[List[StoredCard]]]
        val broken = List(
          """[{"title":null,"width":5,"height":2,"content":{"type":"Sparkline"}}]""",
          """[{"title":null,"width":4,"height":7,"content":{"type":"Sparkline"}}]""",
          """[{"title":"","width":4,"height":2,"content":{"type":"Sparkline"}}]""",
          """[{"width":4,"content":{"type":"Sparkline"}}]""",
          """[7]"""
        )
        assertTrue(broken.forall(codec.decodeJson(_).isLeft))
      },
      test("Sums stored without a currency: literal JSON stored before the currency decodes with none and is written with null") {
        val codec  = JsonCodec.jsonCodec(Schema[List[Card]])
        val filter =
          """"filter":{"q":null,"period":"this-month","from":null,"to":null,"kind":[],"account":["7"],"category":[],"asset":[],"subject":[],"folder":[],"tag":["trip=lviv"],"amountMin":null,"amountMax":null}"""
        val dated =
          """"filter":{"q":"кафе","period":null,"from":"2026-01-01","to":null,"kind":["Spending"],"account":[],"category":["9"],"asset":["3"],"subject":["4"],"folder":["5"],"tag":[],"amountMin":"5.50","amountMax":"100"}"""
        val before = List(
          s"""{"title":"Витрати й доходи","width":4,"height":3,"content":{"type":"IncomeExpenses",$filter,"compare":"Previous"}}""",
          s"""{"title":null,"width":4,"height":4,"content":{"type":"TopCategories",$dated,"side":"Income","groupBy":"Folders","limit":10}}""",
          """{"title":null,"width":4,"height":2,"content":{"type":"NetWorth","accounts":[],"folders":[],"currencies":[]}}"""
        )
        val stored = s"[${before.mkString(",")}]"
        val read   = codec.decodeJson(stored)
        assertTrue(
          read.map(_.map(_.content.getClass.getSimpleName)) == Right(List("IncomeExpenses", "TopCategories", "NetWorth")),
          read.map(_.collect { case Card(_, _, _, CardContent.IncomeExpenses(_, _, c, _)) => c }) == Right(List(None)),
          read.map(_.collect { case Card(_, _, _, CardContent.TopCategories(_, _, _, _, c, _, _)) => c }) == Right(List(None)),
          read.map(c => codec.encodeJson(c, None).toString) == Right(
            stored
              .replace(""""compare":"Previous"}""", """"compare":"Previous","currency":null,"ownPeriod":null}""")
              .replace(""""limit":10}""", """"limit":10,"currency":null,"view":null,"ownPeriod":null}""")
              .replace(""""currencies":[]}""", """"currencies":[],"prices":null}""")
          )
        )
      },
      test("the cards with a filter and a currency are pinned: literal stored JSON decodes and encodes to itself") {
        val codec  = JsonCodec.jsonCodec(Schema[List[Card]])
        val filter =
          """"filter":{"q":null,"period":"last-12-months","from":null,"to":null,"kind":[],"account":["7"],"category":[],"asset":[],"subject":[],"folder":[],"tag":[],"amountMin":null,"amountMax":null}"""
        val cards = List(
          s"""{"title":null,"width":4,"height":3,"content":{"type":"IncomeExpenses",$filter,"compare":"None","currency":"3","ownPeriod":true}}""",
          s"""{"title":null,"width":4,"height":4,"content":{"type":"TopCategories",$filter,"side":"Expenses","groupBy":"Categories","limit":5,"currency":null,"view":null,"ownPeriod":false}}""",
          s"""{"title":null,"width":6,"height":4,"content":{"type":"TopCategories",$filter,"side":"Expenses","groupBy":"Folders","limit":8,"currency":"3","view":"Pie","ownPeriod":null}}""",
          s"""{"title":null,"width":6,"height":5,"content":{"type":"TopCategories",$filter,"side":"Expenses","groupBy":"FoldersAndCategories","limit":5,"currency":"3","view":"Pie","ownPeriod":true}}""",
          """{"title":null,"width":4,"height":2,"content":{"type":"NetWorth","accounts":[],"folders":[],"currencies":[],"prices":null}}"""
        )
        val stored = s"[${cards.mkString(",")}]"
        assertTrue(codec.decodeJson(stored).map(c => codec.encodeJson(c, None).toString) == Right(stored))
      },
      test(
        "Top categories stored without a view: a card stored before the view decodes with none, and a field this server does not know is ignored"
      ) {
        val codec  = JsonCodec.jsonCodec(Schema[List[Card]])
        val filter =
          """"filter":{"q":null,"period":"this-month","from":null,"to":null,"kind":[],"account":[],"category":[],"asset":[],"subject":[],"folder":[],"tag":[],"amountMin":null,"amountMax":null}"""
        def read(more: String) =
          codec
            .decodeJson(
              s"""[{"title":null,"width":4,"height":4,"content":{"type":"TopCategories",$filter,"side":"Expenses","groupBy":"Categories","limit":10,"currency":null$more}}]"""
            )
            .map(_.map(_.content).collect { case CardContent.TopCategories(_, _, _, limit, _, view, _) => (limit, view) })
        assertTrue(
          read("") == Right(List((10, None))),
          read(""","view":"Pie","later":"x"""") == Right(List((10, Some(TopView.Pie))))
        )
      },
      test("Net worth cards stored without a price source: they decode with none, and a field this server does not know is ignored") {
        val codec              = JsonCodec.jsonCodec(Schema[List[Card]])
        def read(more: String) =
          codec
            .decodeJson(
              s"""[{"title":null,"width":4,"height":2,"content":{"type":"NetWorth","accounts":[],"folders":[],"currencies":[]$more}},{"title":null,"width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":[],"folders":[],"period":"this-year","from":null,"to":null,"step":null,"currency":null$more}}]"""
            )
            .map(_.map(_.content).collect {
              case CardContent.NetWorth(_, _, _, prices)                     => prices
              case CardContent.NetWorthTrend(_, _, _, _, _, _, _, prices, _) => prices
            })
        assertTrue(
          read("") == Right(List(None, None)),
          read(""","prices":"Market","later":"x"""") == Right(List.fill(2)(Some(PriceScope.Market)))
        )
      },
      test("the chart cards are pinned: literal stored JSON decodes and encodes to itself") {
        val codec  = JsonCodec.jsonCodec(Schema[List[Card]])
        val filter =
          """"filter":{"q":null,"period":null,"from":"2026-10-01","to":"2026-12-31","kind":[],"account":[],"category":["9"],"asset":[],"subject":[],"folder":[],"tag":[],"amountMin":null,"amountMax":null}"""
        val cards = List(
          """{"title":null,"width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":["1"],"folders":["2"],"period":"last-12-months","from":null,"to":null,"step":"month","currency":"3","prices":null,"ownPeriod":true}}""",
          """{"title":"Дні","width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":[],"folders":[],"period":null,"from":"2026-01-01","to":null,"step":null,"currency":null,"prices":"All","ownPeriod":null}}""",
          s"""{"title":null,"width":6,"height":4,"content":{"type":"IncomeExpensesTrend",$filter,"show":"Expenses","step":"week","currency":null,"ownPeriod":true}}""",
          s"""{"title":null,"width":6,"height":4,"content":{"type":"IncomeExpensesTrend",$filter,"show":"Result","step":"month","currency":null,"ownPeriod":null}}"""
        )
        val stored = s"[${cards.mkString(",")}]"
        val read   = codec.decodeJson(stored)
        assertTrue(
          read.map(c => codec.encodeJson(c, None).toString) == Right(stored),
          read.map(_.map(_.content.getClass.getSimpleName)) ==
            Right(List("NetWorthTrend", "NetWorthTrend", "IncomeExpensesTrend", "IncomeExpensesTrend")),
          read.map(_.head.content) == Right(
            CardContent.NetWorthTrend(
              List(account(1)),
              List(folder(2)),
              Some("last-12-months"),
              None,
              None,
              Some(SeriesStep.Month),
              Some(asset(3)),
              None,
              Some(true)
            )
          )
        )
      },
      test("the allocation card is pinned: literal stored JSON decodes and encodes to itself, and optional settings may be missing") {
        val codec  = JsonCodec.jsonCodec(Schema[List[Card]])
        val stored =
          """[{"title":null,"width":6,"height":5,"content":{"type":"Allocation","accounts":["1"],"folders":["2"],"groupBy":"Folders","currency":"3","prices":"Market"}}]"""
        val short = """[{"width":6,"height":5,"content":{"type":"Allocation","groupBy":"Assets"}}]"""
        assertTrue(
          codec.decodeJson(stored).map(c => codec.encodeJson(c, None).toString) == Right(stored),
          codec.decodeJson(short).map(_.head.content) == Right(CardContent.Allocation(Nil, Nil, AllocationGrouping.Assets, None, None))
        )
      },
      test("entries, unsorted and payments are pinned: literal stored JSON decodes and encodes to itself") {
        val codec = JsonCodec.jsonCodec(Schema[List[Card]])
        val cards = List(
          """{"title":null,"width":4,"height":5,"content":{"type":"Entries","filter":{"q":null,"period":null,"from":null,"to":null,"kind":[],"account":["7"],"category":[],"asset":[],"subject":[],"folder":[],"tag":[],"amountMin":null,"amountMax":null},"limit":5,"ownPeriod":null}}""",
          """{"title":null,"width":3,"height":2,"content":{"type":"Unsorted"}}""",
          """{"title":"Виплати","width":4,"height":5,"content":{"type":"UpcomingPayments","subjects":["1"],"folders":["2"],"days":90,"limit":20}}"""
        )
        val stored = s"[${cards.mkString(",")}]"
        assertTrue(
          codec.decodeJson(stored).map(c => codec.encodeJson(c, None).toString) == Right(stored),
          codec.decodeJson(stored).map(_(1).content) == Right(CardContent.Unsorted()),
          JsonCodec.jsonCodec(Schema[CardContentBody]).decodeJson("""{"type":"Unsorted"}""") == Right(UnsortedBody())
        )
      },
      test("a stored card without a list reads it as empty, and without a currency as none") {
        val codec = JsonCodec.jsonCodec(Schema[List[Card]])
        val cards = codec.decodeJson(
          """[{"width":4,"height":2,"content":{"type":"NetWorth","currencies":["3"]}},{"width":4,"height":2,"content":{"type":"Balances"}}]"""
        )
        assertTrue(
          cards.map(_.map(_.content)) == Right(
            List(CardContent.NetWorth(Nil, Nil, List(asset(3)), None), CardContent.Balances(Nil, Nil, None))
          )
        )
      },
      test("the type tells the content apart") {
        val codec = JsonCodec.jsonCodec(Schema[CardContentBody])
        assertTrue(
          codec.decodeJson("""{"type":"NetWorth","accounts":[],"folders":[],"currencies":["5"]}""") ==
            Right(NetWorthBody(RequiredList.of(Nil), RequiredList.of(Nil), RequiredList.of(List(asset(5))), None)),
          codec.decodeJson("""{"type":"Balances","accounts":["1"],"folders":[]}""") ==
            Right(BalancesBody(RequiredList.of(List(account(1))), RequiredList.of(Nil), None))
        )
      },
      test("the body of a card with a filter keeps an omitted list apart") {
        val codec = JsonCodec.jsonCodec(Schema[CardContentBody])
        val json  = """{"type":"TopCategories","filter":{"period":"this-month","kind":[]},"side":"Expenses","groupBy":"Categories","limit":5}"""
        assertTrue(
          codec.decodeJson(json).map {
            case TopCategoriesBody(f, _, _, _, _, _, _) => (f.kind.values, f.account.values)
            case _                                      => (None, None)
          } == Right((Some(Nil), None))
        )
      },
      test("an unknown view is a malformed body") {
        val codec              = JsonCodec.jsonCodec(Schema[CardContentBody])
        def json(view: String) =
          s"""{"type":"TopCategories","filter":{"period":"this-month"},"side":"Expenses","groupBy":"Categories","limit":5,"view":"$view"}"""
        assertTrue(codec.decodeJson(json("Pie")).isRight, codec.decodeJson(json("Donut")).isLeft)
      },
      test("Unknown type") {
        val codec = JsonCodec.jsonCodec(Schema[CardContentBody])
        assertTrue(codec.decodeJson("""{"type":"Chart","accounts":[],"folders":[]}""").isLeft, codec.decodeJson("""{"accounts":[]}""").isLeft)
      }
    ),
    suite("order")(
      test("moving renumbers from 0 and an index past the end places last") {
        val all                             = List(dashboard(1, 0), dashboard(2, 1), dashboard(3, 2))
        def ids(r: Option[List[Dashboard]]) = r.map(_.map(d => d.id.toLong -> d.idx))
        assertTrue(
          ids(Dashboard.moved(all, DashboardId.fromLong(3), 0)) == Some(List(3L -> 0, 1L -> 1, 2L -> 2)),
          ids(Dashboard.moved(all, DashboardId.fromLong(1), 99)) == Some(List(2L -> 0, 3L -> 1, 1L -> 2)),
          ids(Dashboard.moved(all, DashboardId.fromLong(2), 1)) == Some(List(1L -> 0, 2L -> 1, 3L -> 2)),
          Dashboard.moved(all, DashboardId.fromLong(9), 0).isEmpty
        )
      },
      test("removing renumbers without gaps") {
        val all = List(dashboard(1, 0), dashboard(2, 1), dashboard(3, 2))
        assertTrue(Dashboard.removed(all, DashboardId.fromLong(1)).map(d => d.id.toLong -> d.idx) == List(2L -> 0, 3L -> 1))
      }
    )
  )
}
