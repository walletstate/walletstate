package online.walletstate.dashboards

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.{Json, JsonCursor}
import zio.test.*

object DashboardsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Json): List[Json.Obj] = j match {
    case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }
    case _            => Nil
  }

  private def text(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def number(o: Json.Obj, name: String): Option[Int] = o.get(name).collect { case Json.Num(n) => n.intValue }

  private def names(r: TestResponse): List[String] = objects(r.json).flatMap(text(_, "name"))

  private def idxs(r: TestResponse): List[Int] = objects(r.json).flatMap(number(_, "idx"))

  private def versions(r: TestResponse): List[Int] = objects(r.json).flatMap(number(_, "version"))

  private def violated(r: TestResponse): List[String] =
    objects(r.at("details", "fields").getOrElse(Json.Null)).flatMap(text(_, "field"))

  private def cardTitles(r: TestResponse): List[String] =
    r.at("cards").toList.flatMap(objects).flatMap(text(_, "title"))

  private def netWorth(title: String, width: Int = 4, accounts: String = "[]", folders: String = "[]", currencies: String = "[]") =
    s"""{"title":"$title","width":$width,"height":2,"content":{"type":"NetWorth","accounts":$accounts,"folders":$folders,"currencies":$currencies}}"""

  private def balances(title: String, accounts: String = "[]", folders: String = "[]", currency: Option[String] = None) = {
    val cur = currency.fold("")(c => s""","currency":"$c"""")
    s"""{"title":"$title","width":6,"height":3,"content":{"type":"Balances","accounts":$accounts,"folders":$folders$cur}}"""
  }

  private val NoLists = "\"kind\":[],\"account\":[],\"category\":[],\"asset\":[],\"subject\":[],\"folder\":[],\"tag\":[]"

  private def filterJson(period: String = "\"period\":\"this-month\"", lists: String = NoLists, extra: String = "") =
    s"{$period,$lists$extra}"

  private def incomeExpenses(title: String, filter: String = filterJson()) =
    s"""{"title":"$title","width":4,"height":3,"content":{"type":"IncomeExpenses","filter":$filter,"compare":"Previous"}}"""

  private def topCategories(title: String, filter: String = filterJson(), limit: Int = 5, more: String = "", groupBy: String = "Categories") =
    s"""{"title":"$title","width":4,"height":4,"content":{"type":"TopCategories","filter":$filter,"side":"Expenses","groupBy":"$groupBy","limit":$limit$more}}"""

  private def entries(title: String, filter: String) =
    s"""{"title":"$title","width":4,"height":5,"content":{"type":"Entries","filter":$filter,"limit":5}}"""

  private val unsorted = """{"width":3,"height":2,"content":{"type":"Unsorted"}}"""

  private def payments(title: String, settings: String) =
    s"""{"title":"$title","width":4,"height":5,"content":{"type":"UpcomingPayments",$settings}}"""

  private def content(r: TestResponse, card: Int, path: String*): Option[Json] = {
    val start: Option[Json] = objects(r.json).headOption.flatMap(_.get("cards")).flatMap(objects(_).lift(card)).flatMap(_.get("content"))
    path.foldLeft(start) {
      case (Some(o: Json.Obj), key) => o.get(key)
      case _                        => None
    }
  }

  private val sparkline = """{"type":"Sparkline","series":[1,2],"factor":1.50}"""

  private def placeholder(place: Int, storedType: String, title: Option[String], width: Int = 6) = {
    val named = title.fold("")(t => s""""title":"$t",""")
    s"""{$named"width":$width,"height":3,"content":{"type":"Unsupported","place":$place,"storedType":"$storedType"}}"""
  }

  private def json(text: String): Json.Obj = text.fromJson[Json.Obj].fold(e => throw new IllegalStateException(e), identity)

  /** Puts `content` into a stored card, as a newer version would have written it. */
  private def store(dashboard: String, card: Int, content: String) =
    TestSql.execute(s"UPDATE dashboards SET cards = jsonb_set(cards, '{$card,content}', '$content') WHERE name = '$dashboard'")

  /** The stored cards of the wallet's first dashboard. */
  private def storedCards =
    TestSql.strings("SELECT cards FROM dashboards ORDER BY idx LIMIT 1").map(_.flatMap(_.fromJson[List[Json.Obj]].toOption.toList.flatten))

  /** The cards of a dashboard, or of the first one of a list. */
  private def cards(r: TestResponse): List[Json.Obj] =
    r.at("cards").orElse(objects(r.json).headOption.flatMap(_.get("cards"))).toList.flatMap(objects)

  private def create(c: TestApp.Caller, name: String, cards: String*) =
    c.post("/api/dashboards", s"""{"name":"$name","cards":[${cards.mkString(",")}]}""")

  private def update(c: TestApp.Caller, dashboard: String, version: Int, name: String, cards: String*) =
    c.put(s"/api/dashboards/$dashboard", s"""{"version":$version,"name":"$name","cards":[${cards.mkString(",")}]}""")

  private def move(c: TestApp.Caller, dashboard: String, index: Int) = c.post(s"/api/dashboards/$dashboard/move", s"""{"index":$index}""")

  private def list(c: TestApp.Caller) = c.get("/api/dashboards")

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def second(routes: Routes[Any, Response], owner: TestApp.Caller, username: String) =
    for {
      c    <- TestApp.caller(routes)
      _    <- c.register(username)
      code <- owner.post("/api/wallets/current/invites").map(_.str("code").get)
      _    <- c.post("/api/wallets/join", s"""{"code":"$code"}""")
    } yield c

  def spec =
    (suite("Dashboards")(
      suite("Create a dashboard")(
        test("First dashboard") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд")
          } yield assertTrue(
            r.status == Status.Created,
            r.str("name").contains("Огляд"),
            r.at("idx").contains(Json.Num(0)),
            r.at("version").contains(Json.Num(1)),
            r.at("cards").contains(Json.Arr())
          )
        },
        test("later dashboards come after the existing ones") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- create(c, "Огляд")
            two    <- create(c, "Інвестиції")
            same   <- create(c, "Огляд")
            all    <- list(c)
          } yield assertTrue(
            two.at("idx").contains(Json.Num(1)),
            same.status == Status.Created,
            names(all) == List("Огляд", "Інвестиції", "Огляд"),
            idxs(all) == List(0, 1, 2)
          )
        },
        test("Invalid fields are reported together") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, " ", netWorth("A"), netWorth("B"), netWorth("C", width = 5))
            count  <- TestSql.count("dashboards")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r) == List("name", "cards[2].width"),
            count == 0
          )
        },
        test("Too many currencies") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", netWorth("A", currencies = """["1","2","3","4"]"""))
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.currencies"))
        },
        test("Unknown type") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- c.post(
              "/api/dashboards",
              """{"name":"Огляд","cards":[{"width":4,"height":2,"content":{"type":"Chart","accounts":[],"folders":[]}}]}"""
            )
            count <- TestSql.count("dashboards")
          } yield assertTrue(r.status == Status.BadRequest, r.str("error").contains("InvalidRequest"), count == 0)
        },
        test("Limit of dashboards") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- ZIO.foreachDiscard(1 to 20)(i => create(c, s"D$i"))
            r      <- create(c, "Ще один")
            count  <- TestSql.count("dashboards")
          } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("DashboardLimitReached"), count == 20)
        },
        test("Id outside the wallet") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            theirs <- x.post("/api/accounts", """{"type":"Asset","name":"Чужий","supportedAssets":[],"tags":[]}""").map(id)
            r      <- create(c, "Огляд", balances("Баланси", accounts = s"""["$theirs","99"]""", folders = """["12345"]"""))
            read   <- list(c)
          } yield assertTrue(
            r.status == Status.Created,
            read.json.toString.contains(theirs),
            objects(read.json).size == 1
          )
        }
      ),
      suite("Cards with a filter")(
        test("both types are saved and listed with the filter normalised") {
          val dirty = filterJson(
            period = "\"period\":\" last-month \",\"q\":\"  кафе \"",
            lists =
              "\"kind\":[\"Spending\",\"Spending\"],\"account\":[\"007\",\"7\"],\"category\":[],\"asset\":[],\"subject\":[],\"folder\":[],\"tag\":[\"trip=lviv\"]"
          )
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", incomeExpenses("Витрати й доходи", dirty), topCategories("Топ", limit = 10))
            read   <- list(c)
          } yield assertTrue(
            r.status == Status.Created,
            cardTitles(r) == List("Витрати й доходи", "Топ"),
            content(read, 0, "type").contains(Json.Str("IncomeExpenses")),
            content(read, 0, "filter", "period").contains(Json.Str("last-month")),
            content(read, 0, "filter", "q").contains(Json.Str("кафе")),
            content(read, 0, "filter", "kind").contains(Json.Arr(Json.Str("Spending"))),
            content(read, 0, "filter", "account").contains(Json.Arr(Json.Str("7"))),
            content(read, 0, "filter", "tag").contains(Json.Arr(Json.Str("trip=lviv"))),
            content(read, 0, "compare").contains(Json.Str("Previous")),
            content(read, 1, "type").contains(Json.Str("TopCategories")),
            content(read, 1, "limit").contains(Json.Num(10)),
            content(read, 1, "groupBy").contains(Json.Str("Categories"))
          )
        },
        test("top categories as a pie are saved and listed with their view; without one none is returned") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", topCategories("Кільце", limit = 8, more = ",\"view\":\"Pie\""), topCategories("Список"))
            read   <- list(c)
            many   <- create(c, "Огляд", topCategories("Кільце", limit = 9, more = ",\"view\":\"Pie\""))
          } yield assertTrue(
            r.status == Status.Created,
            content(read, 0, "view").contains(Json.Str("Pie")),
            content(read, 0, "limit").contains(Json.Num(8)),
            !content(read, 1, "view").exists(_ != Json.Null),
            many.status == Status.BadRequest,
            violated(many) == List("cards[0].content.limit")
          )
        },
        test("folders with their categories are saved and listed as a pie and refused as a list") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", topCategories("Кільця", more = ",\"view\":\"Pie\"", groupBy = "FoldersAndCategories"))
            read   <- list(c)
            bars   <- create(c, "Огляд", topCategories("Список", groupBy = "FoldersAndCategories"))
          } yield assertTrue(
            r.status == Status.Created,
            content(read, 0, "groupBy").contains(Json.Str("FoldersAndCategories")),
            content(read, 0, "view").contains(Json.Str("Pie")),
            bars.status == Status.BadRequest,
            violated(bars) == List("cards[0].content.groupBy")
          )
        },
        test("Flow saved and listed") {
          val flow =
            s"""{"title":"Рух коштів","width":8,"height":6,"content":{"type":"MoneyFlow","filter":${filterJson()},"groupBy":"Folders","limit":5}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", flow)
            read   <- list(c)
          } yield assertTrue(
            r.status == Status.Created,
            content(read, 0, "type").contains(Json.Str("MoneyFlow")),
            content(read, 0, "filter", "period").contains(Json.Str("this-month")),
            content(read, 0, "groupBy").contains(Json.Str("Folders")),
            content(read, 0, "limit").contains(Json.Num(5)),
            !content(read, 0, "currency").exists(_ != Json.Null)
          )
        },
        test("Ratio saved and listed") {
          val lists = s"{$NoLists}"
          val part  = s"{${NoLists.replace("\"subject\":[]", "\"subject\":[\"7\"]")}}"
          val ratio =
            s"""{"title":"Покриття","width":4,"height":4,"content":{"type":"Ratio","part":{"show":"Result","filter":$part,"name":"Пасивний дохід"},"whole":{"show":"Expenses","filter":$lists},"withoutPartSubjects":true,"goal":{"kind":"AtLeast","percent":50},"period":"last-12-months"}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", ratio)
            read   <- list(c)
          } yield assertTrue(
            r.status == Status.Created,
            content(read, 0, "type").contains(Json.Str("Ratio")),
            content(read, 0, "part", "show").contains(Json.Str("Result")),
            content(read, 0, "part", "name").contains(Json.Str("Пасивний дохід")),
            content(read, 0, "part", "filter", "subject").contains(Json.Arr(Json.Str("7"))),
            content(read, 0, "whole", "show").contains(Json.Str("Expenses")),
            content(read, 0, "withoutPartSubjects").contains(Json.Bool(true)),
            content(read, 0, "goal", "kind").contains(Json.Str("AtLeast")),
            content(read, 0, "goal", "percent").contains(Json.Num(50)),
            content(read, 0, "period").contains(Json.Str("last-12-months")),
            !content(read, 0, "currency").exists(_ != Json.Null)
          )
        },
        test("Goal out of range") {
          val lists = s"{$NoLists}"
          val ratio =
            s"""{"width":4,"height":4,"content":{"type":"Ratio","part":{"show":"Expenses","filter":$lists},"whole":{"show":"Income","filter":$lists,"name":"${"я" *
                65}"},"goal":{"kind":"AtMost","percent":0},"period":"this-year"}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", ratio)
            count  <- TestSql.count("dashboards")
          } yield assertTrue(
            r.status == Status.BadRequest,
            violated(r).toSet == Set("cards[0].content.goal.percent", "cards[0].content.whole.name"),
            count == 0
          )
        },
        test("Two levels in a flow") {
          val flow =
            s"""{"title":"Рух коштів","width":8,"height":6,"content":{"type":"MoneyFlow","filter":${filterJson()},"groupBy":"FoldersAndCategories","limit":5}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", flow)
            count  <- TestSql.count("dashboards")
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.groupBy"), count == 0)
        },
        test("Invalid filter") {
          val bad = filterJson(period = "\"period\":\"this-month\",\"from\":\"2026-11-01\"", extra = ",\"amountMin\":\"-5\"")
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", incomeExpenses("A", bad))
            count  <- TestSql.count("dashboards")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r) == List("cards[0].content.filter.from", "cards[0].content.filter.amountMin"),
            count == 0
          )
        },
        test("Omitted list") {
          val noAccount = filterJson(lists = "\"kind\":[],\"category\":[],\"asset\":[],\"subject\":[],\"folder\":[],\"tag\":[]")
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", incomeExpenses("A", noAccount))
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.filter.account"))
        },
        test("No period") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", topCategories("A", filterJson(period = "\"q\":\"кафе\"")))
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.filter.period"))
        },
        test("Limit out of range") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", topCategories("A", limit = 11))
            count  <- TestSql.count("dashboards")
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.limit"), count == 0)
        },
        test("Category outside the wallet") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            theirs <- x.post("/api/accounts", """{"type":"Expense","name":"Чужа","supportedAssets":[],"tags":[]}""").map(id)
            filter = filterJson(lists =
              s"\"kind\":[],\"account\":[\"99\"],\"category\":[\"$theirs\"],\"asset\":[],\"subject\":[\"98\"],\"folder\":[\"97\"],\"tag\":[]"
            )
            r      <- create(c, "Огляд", topCategories("Топ", filter))
            read   <- list(c)
            totals <- c.get(s"/api/analytics/categories?period=this-month&category=$theirs")
          } yield assertTrue(
            r.status == Status.Created,
            content(read, 0, "filter", "category").contains(Json.Arr(Json.Str(theirs))),
            totals.status == Status.Ok,
            totals.json.get(JsonCursor.field("rows")).contains(Json.Arr()),
            objects(read.json).size == 1
          )
        },
        test("a card with a filter is changed like any other") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"))
            r      <- update(c, id(d), 1, "Огляд", netWorth("A"), incomeExpenses("Б"))
            bad    <- update(c, id(d), 2, "Огляд", topCategories("В", limit = 2))
          } yield assertTrue(
            r.status == Status.Ok,
            cardTitles(r) == List("A", "Б"),
            bad.status == Status.BadRequest,
            violated(bad) == List("cards[0].content.limit")
          )
        }
      ),
      suite("Cards of entries and payments")(
        test("the three types are saved and listed, with ids of another wallet too") {
          for {
            routes  <- TestApp.routes()
            (c, _)  <- member(routes, "alice")
            (o, _)  <- member(routes, "bob")
            foreign <- o.post("/api/subjects", """{"name":"Депозит Mono"}""").map(id)
            created <- create(
              c,
              "Огляд",
              entries("Останні", filterJson(period = "\"q\":\"кафе\"")),
              unsorted,
              payments("Виплати", s""""subjects":["$foreign"],"folders":["8"],"days":365,"limit":20""")
            )
            read <- list(c)
          } yield assertTrue(
            created.status == Status.Created,
            content(read, 0, "type").contains(Json.Str("Entries")),
            content(read, 0, "filter", "q").contains(Json.Str("кафе")),
            content(read, 0, "limit").contains(Json.Num(5)),
            content(read, 1).contains(Json.Obj("type" -> Json.Str("Unsorted"))),
            content(read, 2, "type").contains(Json.Str("UpcomingPayments")),
            content(read, 2, "subjects").contains(Json.Arr(Json.Str(foreign))),
            content(read, 2, "folders").contains(Json.Arr(Json.Str("8"))),
            content(read, 2, "days").contains(Json.Num(365)),
            content(read, 2, "limit").contains(Json.Num(20)),
            !read.body.contains("Депозит Mono")
          )
        },
        test("Days that are not offered") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", payments("A", "\"subjects\":[],\"folders\":[],\"days\":45,\"limit\":2"))
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.days", "cards[0].content.limit"))
        },
        test("Omitted subjects") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", payments("A", "\"folders\":[],\"days\":90,\"limit\":5"))
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.subjects"))
        }
      ),
      suite("Chart cards")(
        test("both charts and a currency of the sums are saved and listed") {
          val trend =
            s"""{"title":"Вартість","width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":["7"],"folders":[],"period":"last-12-months","step":"month","currency":"3"}}"""
          val bars =
            s"""{"title":"Витрати","width":6,"height":4,"content":{"type":"IncomeExpensesTrend","filter":${filterJson(period =
                "\"period\":\"last-12-months\""
              )},"show":"Expenses"}}"""
          val sums =
            s"""{"title":"Суми","width":4,"height":3,"content":{"type":"IncomeExpenses","filter":${filterJson()},"compare":"None","currency":"3"}}"""
          for {
            routes  <- TestApp.routes()
            (c, _)  <- member(routes, "alice")
            created <- create(c, "Огляд", trend, bars, sums)
            read    <- list(c)
          } yield assertTrue(
            created.status == Status.Created,
            content(read, 0, "type").contains(Json.Str("NetWorthTrend")),
            content(read, 0, "period").contains(Json.Str("last-12-months")),
            content(read, 0, "from").contains(Json.Null),
            content(read, 0, "step").contains(Json.Str("month")),
            content(read, 0, "currency").contains(Json.Str("3")),
            content(read, 1, "type").contains(Json.Str("IncomeExpensesTrend")),
            content(read, 1, "show").contains(Json.Str("Expenses")),
            content(read, 1, "step").contains(Json.Null),
            content(read, 1, "filter", "period").contains(Json.Str("last-12-months")),
            content(read, 2, "currency").contains(Json.Str("3"))
          )
        },
        test("Bars of the result are saved and listed; an unknown side is refused and nothing is stored") {
          def bars(show: String) =
            s"""{"title":"Оренда","width":6,"height":4,"content":{"type":"IncomeExpensesTrend","filter":${filterJson()},"show":"$show"}}"""
          for {
            routes  <- TestApp.routes()
            (c, _)  <- member(routes, "alice")
            refused <- create(c, "Огляд", bars("Profit"))
            empty   <- list(c)
            created <- create(c, "Огляд", bars("Result"))
            read    <- list(c)
          } yield assertTrue(
            refused.status == Status.BadRequest,
            empty.body == "[]",
            created.status == Status.Created,
            content(read, 0, "show").contains(Json.Str("Result"))
          )
        },
        test("Net worth cards are saved with their price source and listed; without one none is returned") {
          def figure(more: String) =
            s"""{"width":4,"height":2,"content":{"type":"NetWorth","accounts":[],"folders":[],"currencies":[]$more}}"""
          def line(more: String) =
            s"""{"width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":[],"folders":[],"period":"this-year"$more}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            made   <- create(c, "Огляд", figure(""), line(""), figure(""","prices":"Market""""), line(""","prices":"All""""))
            read   <- list(c)
          } yield assertTrue(
            made.status == Status.Created,
            content(read, 0, "prices").contains(Json.Null),
            content(read, 1, "prices").contains(Json.Null),
            content(read, 2, "prices").contains(Json.Str("Market")),
            content(read, 3, "prices").contains(Json.Str("All"))
          )
        },
        test("Own period saved: every type with a period keeps the setting") {
          val trend = """{"width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":[],"folders":[],"period":"this-year","ownPeriod":true}}"""
          val bars  =
            s"""{"width":6,"height":4,"content":{"type":"IncomeExpensesTrend","filter":${filterJson()},"show":"Both","ownPeriod":true}}"""
          val sums =
            s"""{"width":4,"height":3,"content":{"type":"IncomeExpenses","filter":${filterJson()},"compare":"None","ownPeriod":true}}"""
          val top =
            s"""{"width":4,"height":4,"content":{"type":"TopCategories","filter":${filterJson()},"side":"Expenses","groupBy":"Categories","limit":5,"ownPeriod":true}}"""
          val entries = s"""{"width":4,"height":4,"content":{"type":"Entries","filter":${filterJson()},"limit":5,"ownPeriod":true}}"""
          for {
            routes  <- TestApp.routes()
            (c, _)  <- member(routes, "alice")
            created <- create(c, "Огляд", trend, bars, sums, top, entries)
            read    <- list(c)
          } yield assertTrue(
            created.status == Status.Created,
            (0 to 4).forall(content(read, _, "ownPeriod").contains(Json.Bool(true)))
          )
        },
        test("Cards stored without the setting: they are listed without an own period") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- create(c, "Огляд", incomeExpenses("A"))
            _      <- TestSql.execute("UPDATE dashboards SET cards = cards #- '{0,content,ownPeriod}'")
            stored <- storedCards
            read   <- list(c)
          } yield assertTrue(
            stored.flatMap(_.get("content")).collect { case o: Json.Obj => o.get("ownPeriod") } == List(None),
            content(read, 0, "type").contains(Json.Str("IncomeExpenses")),
            content(read, 0, "ownPeriod").contains(Json.Null)
          )
        },
        test("An allocation card is saved and listed; an unknown grouping is refused") {
          def allocation(groupBy: String) =
            s"""{"width":6,"height":5,"content":{"type":"Allocation","accounts":["7"],"folders":[],"groupBy":"$groupBy","prices":"Market"}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            bad    <- create(c, "Огляд", allocation("Colours"))
            none   <- TestSql.count("dashboards")
            made   <- create(c, "Огляд", allocation("Accounts"))
            read   <- list(c)
          } yield assertTrue(
            bad.status == Status.BadRequest,
            none == 0,
            made.status == Status.Created,
            content(read, 0, "type").contains(Json.Str("Allocation")),
            content(read, 0, "groupBy").contains(Json.Str("Accounts")),
            content(read, 0, "accounts").contains(Json.Arr(Json.Str("7"))),
            content(read, 0, "currency").contains(Json.Null),
            content(read, 0, "prices").contains(Json.Str("Market"))
          )
        },
        test("Unknown price source") {
          val trend =
            """{"width":6,"height":9,"content":{"type":"NetWorthTrend","accounts":[],"folders":[],"period":"this-year","prices":"Manual"}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", trend)
            count  <- TestSql.count("dashboards")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r) == List("cards[0].height", "cards[0].content.prices"),
            count == 0
          )
        },
        test("Sums stored without a currency") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- create(c, "Огляд", incomeExpenses("A"), topCategories("B"))
            read   <- list(c)
          } yield assertTrue(content(read, 0, "currency").contains(Json.Null), content(read, 1, "currency").contains(Json.Null))
        },
        test("Chart without a period") {
          val trend = """{"width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":[],"folders":[],"step":"decade"}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", trend)
            count  <- TestSql.count("dashboards")
          } yield assertTrue(
            r.status == Status.BadRequest,
            violated(r) == List("cards[0].content.period", "cards[0].content.step"),
            count == 0
          )
        },
        test("Omitted lists of a chart") {
          val trend = """{"width":6,"height":4,"content":{"type":"NetWorthTrend","period":"this-year"}}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", trend)
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("cards[0].content.accounts", "cards[0].content.folders"))
        },
        test("Currency outside the wallet") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            theirs <- x.post("/api/assets", """{"type":"Crypto","ticker":"MINE","name":"Mine","identifiers":[]}""").map(id)
            trend =
              s"""{"width":6,"height":4,"content":{"type":"NetWorthTrend","accounts":[],"folders":[],"period":"this-year","currency":"$theirs"}}"""
            r    <- create(c, "Огляд", trend)
            read <- list(c)
            flow <- c.get(s"/api/analytics/income-expenses?period=this-year&in=$theirs")
          } yield assertTrue(
            r.status == Status.Created,
            content(read, 0, "currency").contains(Json.Str(theirs)),
            flow.status == Status.NotFound,
            flow.str("error").contains("AssetNotFound"),
            !flow.body.contains("Mine")
          )
        }
      ),
      suite("Cards this version cannot read")(
        test("Unknown type among other cards") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- create(c, "Огляд", netWorth("Чиста вартість"), balances("Ряд", accounts = """["12345"]"""))
            _      <- create(c, "Інвестиції", netWorth("C"))
            before <- list(c)
            _      <- store("Огляд", 1, sparkline)
            all    <- list(c)
            logs   <- ZTestLogger.logOutput
            warnings = logs.filter(_.logLevel == LogLevel.Warning).map(_.message())
          } yield assertTrue(
            all.status == Status.Ok,
            names(all) == List("Огляд", "Інвестиції"),
            content(all, 0) == content(before, 0),
            cards(all).lift(1).contains(json(placeholder(1, "Sparkline", Some("Ряд")))),
            !all.body.contains("series"),
            warnings.exists(m => m.contains("place 1") && m.contains("Sparkline")),
            !warnings.exists(_.contains("series"))
          )
        },
        test("Known type with settings of a newer version") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- create(c, "Огляд", balances("Склад"))
            _      <- store("Огляд", 0, """{"type":"Allocation","accounts":[],"folders":[],"groupBy":"Colours"}""")
            all    <- list(c)
          } yield assertTrue(content(all, 0).contains(json("""{"type":"Unsupported","place":0,"storedType":"Allocation"}""")))
        },
        test("a period and a limit only a newer version allows make placeholders, and the dashboard can still be saved") {
          val period = """{"type":"NetWorthTrend","accounts":[],"folders":[],"period":"last-24-months"}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", balances("A"), topCategories("B"), entries("C", filterJson()))
            _      <- store("Огляд", 0, period)
            _      <- TestSql.execute("UPDATE dashboards SET cards = jsonb_set(cards, '{1,content,limit}', '15')")
            all    <- list(c)
            shown = cards(all).map(_.toString)
            r      <- update(c, id(d), 1, "Головний", shown*)
            stored <- storedCards
          } yield assertTrue(
            content(all, 0).contains(json("""{"type":"Unsupported","place":0,"storedType":"NetWorthTrend"}""")),
            content(all, 1).contains(json("""{"type":"Unsupported","place":1,"storedType":"TopCategories"}""")),
            content(all, 2, "type").contains(Json.Str("Entries")),
            r.status == Status.Ok,
            stored.head.toString.contains("last-24-months"),
            stored(1).toString.contains(""""limit":15""")
          )
        },
        test("a stored card that calls itself a placeholder is one that cannot be read") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- create(c, "Огляд", netWorth("A"), balances("B"))
            _      <- store("Огляд", 1, """{"type":"Unsupported","place":7,"storedType":"NetWorth"}""")
            all    <- list(c)
          } yield assertTrue(content(all, 1).contains(json("""{"type":"Unsupported","place":1,"storedType":"Unsupported"}""")))
        },
        test("a stored card without a valid frame is a server error") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- create(c, "Огляд", netWorth("A"))
            _      <- TestSql.execute("UPDATE dashboards SET cards = jsonb_set(cards, '{0,width}', '5')")
            all    <- list(c)
          } yield assertTrue(all.status == Status.InternalServerError)
        },
        test("Renaming keeps the stored card") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", balances("Ряд"), netWorth("A"))
            _      <- store("Огляд", 0, sparkline)
            r      <- update(c, id(d), 1, "Головний", netWorth("A"), placeholder(0, "Whatever", Some("Ряд")))
            stored <- storedCards
          } yield assertTrue(
            r.status == Status.Ok,
            r.at("version").contains(Json.Num(2)),
            cardTitles(r) == List("A", "Ряд"),
            cards(r).lift(1).contains(json(placeholder(1, "Sparkline", Some("Ряд")))),
            stored.lift(1).contains(json(s"""{"title":"Ряд","width":6,"height":3,"content":$sparkline}"""))
          )
        },
        test("what a newer version keeps beside the content of a card stays too") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", balances("Ряд"))
            _      <- store("Огляд", 0, sparkline)
            _      <- TestSql.execute("""UPDATE dashboards SET cards = jsonb_set(cards, '{0,accent}', '"teal"')""")
            _      <- update(c, id(d), 1, "Огляд", placeholder(0, "Sparkline", None))
            stored <- storedCards
          } yield assertTrue(stored == List(json(s"""{"title":null,"width":6,"height":3,"accent":"teal","content":$sparkline}""")))
        },
        test("Resizing the placeholder") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", balances("Ряд"))
            _      <- store("Огляд", 0, sparkline)
            r      <- update(c, id(d), 1, "Огляд", placeholder(0, "Sparkline", Some("Ряд"), width = 12))
            stored <- storedCards
          } yield assertTrue(
            r.status == Status.Ok,
            stored == List(json(s"""{"title":"Ряд","width":12,"height":3,"content":$sparkline}"""))
          )
        },
        test("Leaving the placeholder out") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"), balances("Ряд"))
            _      <- store("Огляд", 1, sparkline)
            r      <- update(c, id(d), 1, "Огляд", netWorth("A"))
            stored <- storedCards
          } yield assertTrue(r.status == Status.Ok, stored.size == 1, !stored.toString.contains("Sparkline"))
        },
        test("a place of a card this version can read keeps that card") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A", currencies = """["3"]"""))
            r      <- update(c, id(d), 1, "Огляд", placeholder(0, "NetWorth", Some("B")))
          } yield assertTrue(
            r.status == Status.Ok,
            cardTitles(r) == List("B"),
            cards(r).headOption.flatMap(_.get("content")).exists(_.toString.contains(""""currencies":["3"]"""))
          )
        },
        test("Place that is not stored") {
          for {
            routes   <- TestApp.routes()
            (c, _)   <- member(routes, "alice")
            d        <- create(c, "Огляд", netWorth("A"), balances("B"))
            r        <- update(c, id(d), 1, "Інша", placeholder(5, "Sparkline", None))
            negative <- update(c, id(d), 1, "Інша", placeholder(-1, "Sparkline", None))
            all      <- list(c)
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("DashboardCardNotStored"),
            r.at("details", "place").contains(Json.Num(5)),
            negative.str("error").contains("DashboardCardNotStored"),
            names(all) == List("Огляд"),
            versions(all) == List(1)
          )
        },
        test("Same place twice") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"), balances("Ряд"))
            _      <- store("Огляд", 1, sparkline)
            r      <- update(
              c,
              id(d),
              1,
              "Огляд",
              placeholder(1, "Sparkline", None),
              netWorth("A"),
              placeholder(1, "Sparkline", None, width = 5)
            )
            all <- list(c)
          } yield assertTrue(
            r.status == Status.BadRequest,
            violated(r) == List("cards[2].width", "cards[2].content.place"),
            versions(all) == List(1)
          )
        },
        test("Conflict before a wrong place") {
          for {
            routes <- TestApp.routes()
            (a, _) <- member(routes, "alice")
            b      <- second(routes, a, "bob")
            d      <- create(a, "Огляд", netWorth("A"), balances("Ряд"))
            _      <- store("Огляд", 1, sparkline)
            _      <- update(a, id(d), 1, "Огляд", netWorth("A"))
            late   <- update(b, id(d), 1, "Огляд", placeholder(1, "Sparkline", None))
          } yield assertTrue(late.status == Status.Conflict, late.str("error").contains("DashboardVersionConflict"))
        },
        test("Placeholder in a new dashboard") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- create(c, "Огляд", placeholder(0, "Sparkline", None))
            count  <- TestSql.count("dashboards")
          } yield assertTrue(
            r.status == Status.BadRequest,
            violated(r) == List("cards[0].content.type"),
            !r.body.contains("Unsupported"),
            count == 0
          )
        },
        test("dashboards beside such a card are created, moved and deleted") {
          for {
            routes  <- TestApp.routes()
            (c, _)  <- member(routes, "alice")
            _       <- create(c, "Огляд", balances("Ряд"))
            _       <- store("Огляд", 0, sparkline)
            two     <- create(c, "Інвестиції")
            moved   <- move(c, id(two), 0)
            deleted <- c.delete(s"/api/dashboards/${id(two)}")
            all     <- list(c)
            stored  <- storedCards
          } yield assertTrue(
            two.status == Status.Created,
            names(moved) == List("Інвестиції", "Огляд"),
            deleted.status == Status.NoContent,
            names(all) == List("Огляд"),
            idxs(all) == List(0),
            stored.head.get("content").contains(json(sparkline))
          )
        }
      ),
      suite("Change a dashboard")(
        test("Cards are replaced in the given order") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"), netWorth("B"))
            r      <- update(c, id(d), 1, "Огляд", netWorth("B"), balances("C"))
            read   <- list(c)
          } yield assertTrue(
            r.status == Status.Ok,
            r.at("version").contains(Json.Num(2)),
            cardTitles(r) == List("B", "C"),
            r.str("id").contains(id(d)),
            r.at("idx").contains(Json.Num(0)),
            objects(read.json).size == 1
          )
        },
        test("the name is replaced too, and an empty list removes every card") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"))
            r      <- update(c, id(d), 1, "Головний")
          } yield assertTrue(r.str("name").contains("Головний"), cardTitles(r).isEmpty, r.at("version").contains(Json.Num(2)))
        },
        test("Two members change the same dashboard") {
          for {
            routes <- TestApp.routes()
            (a, _) <- member(routes, "alice")
            b      <- second(routes, a, "bob")
            d      <- create(a, "Огляд", netWorth("A"))
            first  <- update(a, id(d), 1, "Огляд", netWorth("Перший"))
            late   <- update(b, id(d), 1, "Огляд", netWorth("Другий"))
            read   <- list(a)
          } yield assertTrue(
            first.status == Status.Ok,
            late.status == Status.Conflict,
            late.str("error").contains("DashboardVersionConflict"),
            late.at("details", "current").contains(Json.Num(2)),
            read.json.toString.contains("Перший"),
            !read.json.toString.contains("Другий")
          )
        },
        test("an invalid change leaves the dashboard as it was") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"))
            bad    <- update(c, id(d), 1, "", netWorth("A", width = 5))
            read   <- list(c)
          } yield assertTrue(
            bad.status == Status.BadRequest,
            violated(bad) == List("name", "cards[0].width"),
            versions(read) == List(1),
            names(read) == List("Огляд")
          )
        },
        test("an unknown dashboard is not found") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            r      <- update(c, "12345", 1, "Огляд")
          } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("DashboardNotFound"))
        }
      ),
      suite("Omitted fields are refused, never read as empty")(
        test("a change without cards keeps the cards and is refused") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"), netWorth("B"))
            r      <- c.put(s"/api/dashboards/${id(d)}", """{"version":1,"name":"Огляд"}""")
            read   <- list(c)
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r) == List("cards"),
            r.at("details", "fields").toList.flatMap(objects).flatMap(_.get("rule")).toString.contains("required"),
            versions(read) == List(1),
            objects(read.json).flatMap(o => o.get("cards").toList.flatMap(objects)).size == 2
          )
        },
        test("a card without accounts, folders or currencies is refused, an explicit empty list is valid") {
          def body(version: Int, content: String) =
            s"""{"version":$version,"name":"Огляд","cards":[{"width":4,"height":2,"content":$content}]}"""
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"))
            put = (version: Int, content: String) => c.put(s"/api/dashboards/${id(d)}", body(version, content))
            noAccounts   <- put(1, """{"type":"NetWorth","folders":[],"currencies":[]}""")
            noFolders    <- put(1, """{"type":"NetWorth","accounts":[],"currencies":[]}""")
            noCurrencies <- put(1, """{"type":"NetWorth","accounts":[],"folders":[]}""")
            misspelled   <- put(1, """{"type":"Balances","acounts":[],"folders":[]}""")
            balancesNone <- put(1, """{"type":"Balances","accounts":[],"folders":[]}""")
            empty        <- put(2, """{"type":"NetWorth","accounts":[],"folders":[],"currencies":[]}""")
            read         <- list(c)
          } yield assertTrue(
            noAccounts.status == Status.BadRequest,
            violated(noAccounts) == List("cards[0].content.accounts"),
            violated(noFolders) == List("cards[0].content.folders"),
            violated(noCurrencies) == List("cards[0].content.currencies"),
            violated(misspelled) == List("cards[0].content.accounts"),
            noAccounts.str("error").contains("ValidationFailed"),
            balancesNone.status == Status.Ok,
            empty.status == Status.Ok,
            versions(read) == List(3),
            noAccounts.at("details", "fields").toList.flatMap(objects).flatMap(_.get("rule")).toString.contains("required")
          )
        },
        test("a dashboard may be created without cards, a card still needs its lists") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            bare   <- c.post("/api/dashboards", """{"name":"Огляд"}""")
            bad    <- c.post("/api/dashboards", """{"name":"Огляд","cards":[{"width":4,"height":2,"content":{"type":"NetWorth"}}]}""")
          } yield assertTrue(
            bare.status == Status.Created,
            bare.at("cards").contains(Json.Arr()),
            bad.status == Status.BadRequest,
            violated(bad) == List("cards[0].content.accounts", "cards[0].content.folders", "cards[0].content.currencies")
          )
        }
      ),
      suite("Concurrent writes")(
        test("two changes on one version: one wins, the other conflicts") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"))
            both   <- update(c, id(d), 1, "Перший", netWorth("B")).zipPar(update(c, id(d), 1, "Другий", netWorth("C")))
            read   <- list(c)
            codes  = List(both._1, both._2).map(_.status).sortBy(_.code)
            winner = List(both._1, both._2).find(_.status == Status.Ok)
          } yield assertTrue(
            codes == List(Status.Ok, Status.Conflict),
            List(both._1, both._2).filter(_.status == Status.Conflict).forall(_.str("error").contains("DashboardVersionConflict")),
            versions(read) == List(2),
            winner.flatMap(_.str("name")) == names(read).headOption
          )
        },
        test("a change in parallel with a delete: the delete succeeds, the change wins or finds nothing") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            d      <- create(c, "Огляд", netWorth("A"))
            raced  <- update(c, id(d), 1, "Нове", netWorth("B")).zipPar(c.delete(s"/api/dashboards/${id(d)}"))
            read   <- list(c)
            (put, del) = raced
          } yield assertTrue(
            del.status == Status.NoContent,
            put.status == Status.Ok || (put.status == Status.NotFound && put.str("error").contains("DashboardNotFound")),
            objects(read.json).isEmpty
          )
        },
        test("parallel creates at the limit: exactly the room left is filled") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            _      <- ZIO.foreachDiscard(1 to 17)(i => create(c, s"D$i"))
            made   <- ZIO.foreachPar(1 to 6)(i => create(c, s"P$i")).map(_.toList)
            read   <- list(c)
            count  <- TestSql.count("dashboards")
          } yield assertTrue(
            made.count(_.status == Status.Created) == 3,
            made.filter(_.status != Status.Created).forall(r => r.status == Status.Conflict && r.str("error").contains("DashboardLimitReached")),
            count == 20,
            idxs(read) == (0 until 20).toList
          )
        }
      ),
      suite("Move a dashboard")(
        test("Another main dashboard") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            a      <- create(c, "Огляд")
            _      <- create(c, "Інвестиції")
            cash   <- create(c, "Готівка")
            _      <- update(c, id(a), 1, "Огляд")
            r      <- move(c, id(cash), 0)
            read   <- list(c)
          } yield assertTrue(
            r.status == Status.Ok,
            names(r) == List("Готівка", "Огляд", "Інвестиції"),
            idxs(r) == List(0, 1, 2),
            versions(r) == List(1, 2, 1),
            read.json == r.json
          )
        },
        test("an index past the end places it last, a negative index is invalid") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            a      <- create(c, "A")
            _      <- create(c, "B")
            last   <- move(c, id(a), 50)
            bad    <- move(c, id(a), -1)
            gone   <- move(c, "12345", 0)
          } yield assertTrue(
            names(last) == List("B", "A"),
            bad.status == Status.BadRequest,
            violated(bad) == List("index"),
            gone.status == Status.NotFound,
            gone.str("error").contains("DashboardNotFound")
          )
        }
      ),
      suite("Delete a dashboard")(
        test("Deleting the main dashboard") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            a      <- create(c, "Огляд")
            _      <- create(c, "Інвестиції")
            r      <- c.delete(s"/api/dashboards/${id(a)}")
            read   <- list(c)
            again  <- c.delete(s"/api/dashboards/${id(a)}")
          } yield assertTrue(
            r.status == Status.NoContent,
            names(read) == List("Інвестиції"),
            idxs(read) == List(0),
            again.status == Status.NotFound
          )
        },
        test("the last dashboard may be deleted too") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            a      <- create(c, "Огляд")
            r      <- c.delete(s"/api/dashboards/${id(a)}")
            read   <- list(c)
          } yield assertTrue(r.status == Status.NoContent, objects(read.json).isEmpty)
        },
        test("concurrent creates and deletes keep the positions without gaps") {
          for {
            routes <- TestApp.routes()
            (c, _) <- member(routes, "alice")
            made   <- ZIO.foreachPar(1 to 8)(i => create(c, s"D$i")).map(_.toList)
            _      <- ZIO.foreachParDiscard(made.take(4))(d => c.delete(s"/api/dashboards/${id(d)}"))
            _      <- ZIO.foreachParDiscard(made.drop(4).take(2))(d => move(c, id(d), 0))
            read   <- list(c)
          } yield assertTrue(idxs(read) == List(0, 1, 2, 3))
        }
      ),
      suite("Isolation")(
        test("Shared by the members") {
          for {
            routes <- TestApp.routes()
            (a, _) <- member(routes, "alice")
            (x, _) <- member(routes, "xena")
            b      <- second(routes, a, "bob")
            _      <- create(a, "Огляд", netWorth("A"))
            _      <- create(x, "Бюджет")
            read   <- list(b)
          } yield assertTrue(
            names(read) == List("Огляд"),
            objects(read.json).flatMap(o => o.get("cards").toList.flatMap(objects)).flatMap(text(_, "title")) == List("A")
          )
        },
        test("Another wallet's dashboard") {
          for {
            routes <- TestApp.routes()
            (a, _) <- member(routes, "alice")
            (x, _) <- member(routes, "xena")
            theirs <- create(x, "Бюджет", netWorth("X"))
            put    <- update(a, id(theirs), 1, "Моє")
            mv     <- move(a, id(theirs), 0)
            del    <- a.delete(s"/api/dashboards/${id(theirs)}")
            mine   <- list(x)
          } yield assertTrue(
            put.status == Status.NotFound,
            put.str("error").contains("DashboardNotFound"),
            mv.status == Status.NotFound,
            del.status == Status.NotFound,
            names(mine) == List("Бюджет"),
            versions(mine) == List(1)
          )
        },
        test("Isolation without the service") {
          for {
            routes  <- TestApp.routes()
            (a, wa) <- member(routes, "alice")
            (x, wx) <- member(routes, "xena")
            _       <- create(a, "Огляд")
            _       <- create(x, "Бюджет")
            seen    <- TestSql.asApp(Map("app.wallet_id" -> wa))("SELECT name FROM dashboards")
            none    <- TestSql.asApp(Map.empty)("SELECT name FROM dashboards")
            other = s"INSERT INTO dashboards (wallet_id, id, name, idx, version, cards) VALUES ($wx, 1, 'Чужий', 5, 1, '[]')"
            own   = s"INSERT INTO dashboards (wallet_id, id, name, idx, version, cards) VALUES ($wa, 1, 'Мій', 5, 1, '[]')"
            refused <- TestSql.refusal(Map("app.wallet_id" -> wa))(other)
            allowed <- TestSql.refusal(Map("app.wallet_id" -> wa))(own)
          } yield assertTrue(
            seen == List("Огляд"),
            none.isEmpty,
            refused.map(_.state).contains(TestSql.PolicyViolation),
            allowed.isEmpty
          )
        }
      ),
      suite("Auth")(
        test("every route needs a signed-in member of a wallet") {
          for {
            routes <- TestApp.routes()
            anon   <- TestApp.caller(routes)
            l      <- list(anon)
            p      <- create(anon, "Огляд")
            u      <- update(anon, "1", 1, "Огляд")
            m      <- move(anon, "1", 0)
            d      <- anon.delete("/api/dashboards/1")
          } yield assertTrue(List(l, p, u, m, d).forall(_.status == Status.Unauthorized))
        },
        test("a signed-in user without a wallet is refused") {
          for {
            routes <- TestApp.routes()
            c      <- TestApp.caller(routes)
            _      <- c.register("alice")
            l      <- list(c)
          } yield assertTrue(l.status == Status.Unauthorized, l.str("error").contains("WalletContextRequired"))
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
