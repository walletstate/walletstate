package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse}
import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json
import zio.test.*

import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.Instant

object AnalyticsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def enc(s: String): String = URLEncoder.encode(s, StandardCharsets.UTF_8)

  private def tagJson(pairs: List[String]): String =
    pairs.map(_.split("=", 2)).map(p => s"""{"key":${Json.Str(p(0)).toJson},"value":${Json.Str(p(1)).toJson}}""").mkString("[", ",", "]")

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- c.createWallet(s"Гаманець $username")
    } yield c

  private final case class World(
      uah: String,
      eur: String,
      mono: String,
      privat: String,
      groceries: String,
      household: String,
      travel: String,
      fees: String,
      clothes: String,
      cafe: String,
      hotel: String,
      repair: String,
      gifts: String,
      salary: String,
      food: String,
      flat: String,
      unsorted: String
  )

  private def post(c: TestApp.Caller, path: String, body: String): Task[String] = c.post(path, body).map(id)

  private def account(c: TestApp.Caller, tpe: String, name: String, folder: Option[String] = None): Task[String] =
    post(
      c,
      "/api/accounts",
      s"""{"type":"$tpe","folder":${folder.fold("null")(f => s"\"$f\"")},"name":"$name","supportedAssets":[],"tags":[]}"""
    )

  private def world(c: TestApp.Caller): Task[World] =
    for {
      uah    <- post(c, "/api/assets", """{"type":"Fiat","ticker":"UAH","name":"UAH","identifiers":[]}""")
      eur    <- post(c, "/api/assets", """{"type":"Fiat","ticker":"EUR","name":"EUR","identifiers":[]}""")
      mono   <- account(c, "Asset", "Mono Black")
      privat <- account(c, "Asset", "Privat")
      food   <- post(c, "/api/folders", """{"kind":"Expense","parent":null,"name":"Їжа"}""")
      groc   <- account(c, "Expense", "Продукти", Some(food))
      cafe   <- account(c, "Expense", "Кафе", Some(food))
      house  <- account(c, "Expense", "Побут")
      travel <- account(c, "Expense", "Подорожі")
      fees   <- account(c, "Expense", "Комісії")
      cloth  <- account(c, "Expense", "Одяг")
      hotel  <- account(c, "Expense", "Готель")
      repair <- account(c, "Expense", "Ремонт")
      gifts  <- account(c, "Expense", "Подарунки")
      salary <- account(c, "Income", "Зарплата")
      flat   <- post(c, "/api/subjects", """{"name":"Квартира","tags":[]}""")
      system <- c.get("/api/accounts")
      sys = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield World(uah, eur, mono, privat, groc, house, travel, fees, cloth, cafe, hotel, repair, gifts, salary, food, flat, sys("Unsorted"))

  private final case class P(account: String, asset: String, amount: String, subject: Option[String] = None, tags: List[String] = Nil)

  private def postings(ps: List[P]): String =
    ps.map(p =>
      s"""{"account":"${p.account}","asset":"${p.asset}","amount":"${p.amount}","subject":${p.subject.fold("null")(s => s"\"$s\"")},"tags":${tagJson(
          p.tags
        )}}"""
    ).mkString(",")

  private def entry(c: TestApp.Caller, ps: List[P], at: String = "2026-11-10T10:00:00Z", tags: List[String] = Nil) =
    c.post("/api/entries", s"""{"datetime":"$at","tags":${tagJson(tags)},"postings":[${postings(ps)}]}""")

  private def spend(
      c: TestApp.Caller,
      w: World,
      category: String,
      amount: String,
      at: String = "2026-11-10T10:00:00Z",
      asset: Option[String] = None
  ) = {
    val a = asset.getOrElse(w.uah)
    entry(c, List(P(w.mono, a, s"-$amount"), P(category, a, amount)), at)
  }

  private def totals(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/categories?$params")

  // The rows as "category:asset:amount[:compared]" over the names of the world, in the response order.
  private def rows(r: TestResponse, w: World): List[String] = {
    val names = Map(
      w.groceries -> "Продукти",
      w.household -> "Побут",
      w.travel    -> "Подорожі",
      w.fees      -> "Комісії",
      w.clothes   -> "Одяг",
      w.cafe      -> "Кафе",
      w.hotel     -> "Готель",
      w.repair    -> "Ремонт",
      w.gifts     -> "Подарунки",
      w.salary    -> "Зарплата",
      w.unsorted  -> "Unsorted"
    )
    val assets                                = Map(w.uah -> "UAH", w.eur -> "EUR")
    def num(o: Json.Obj, key: String): String = o.get(key) match {
      case Some(Json.Str(s)) => BigDecimal(s).bigDecimal.stripTrailingZeros.toPlainString
      case _                 => "-"
    }
    objects(r.at("rows")).map { o =>
      val compared = o.get("comparedAmount") match {
        case Some(Json.Str(_)) => s":${num(o, "comparedAmount")}"
        case _                 => ""
      }
      s"${names(field(o, "category").get)}:${assets(field(o, "asset").get)}:${num(o, "amount")}$compared"
    }
  }

  private def span(r: TestResponse, key: String): Option[(Option[String], Option[String])] = r.at(key) match {
    case Some(o: Json.Obj) => Some((field(o, "from"), field(o, "to")))
    case _                 => None
  }

  private val Nov = "from=2026-11-01&to=2026-11-30"

  def spec =
    (suite("Analytics")(
      suite("Totals by category")(
        test("Spending and income of a month") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "800")
            _      <- spend(c, w, w.groceries, "200", "2026-11-20T10:00:00Z")
            _      <- spend(c, w, w.travel, "50", asset = Some(w.eur))
            _      <- entry(c, List(P(w.mono, w.uah, "40000"), P(w.salary, w.uah, "-40000")), "2026-11-05T10:00:00Z")
            _      <- spend(c, w, w.cafe, "70", "2026-10-31T10:00:00Z")
            r      <- totals(c, Nov)
          } yield assertTrue(
            r.status == Status.Ok,
            rows(r, w).toSet == Set("Продукти:UAH:1000", "Подорожі:EUR:50", "Зарплата:UAH:-40000"),
            span(r, "period").contains((Some("2026-11-01"), Some("2026-11-30"))),
            r.at("compared").contains(Json.Null)
          )
        },
        test("Assets are never added together") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.travel, "3000")
            _      <- spend(c, w, w.travel, "120", asset = Some(w.eur))
            r      <- totals(c, Nov)
          } yield assertTrue(rows(r, w).size == 2, rows(r, w).toSet == Set("Подорожі:UAH:3000", "Подорожі:EUR:120"))
        },
        test("Fee of a transfer is spending") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-1010"), P(w.privat, w.uah, "1000"), P(w.fees, w.uah, "10")))
            r      <- totals(c, Nov)
          } yield assertTrue(rows(r, w) == List("Комісії:UAH:10"))
        },
        test("Refund reduces its category") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.clothes, "2000")
            _      <- entry(c, List(P(w.mono, w.uah, "500"), P(w.clothes, w.uah, "-500")), "2026-11-12T10:00:00Z")
            r      <- totals(c, Nov)
          } yield assertTrue(rows(r, w) == List("Одяг:UAH:1500"))
        },
        test("A category that nets to zero is left out") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.clothes, "500")
            _      <- entry(c, List(P(w.mono, w.uah, "500"), P(w.clothes, w.uah, "-500")), "2026-11-12T10:00:00Z")
            r      <- totals(c, Nov)
          } yield assertTrue(rows(r, w).isEmpty)
        },
        test("Deleted and changed entries") {
          for {
            routes  <- TestApp.routes()
            c       <- member(routes, "alice")
            w       <- world(c)
            changed <- spend(c, w, w.cafe, "300")
            gone    <- spend(c, w, w.cafe, "999")
            _       <- c.put(
              s"/api/entries/${id(changed)}",
              s"""{"version":1,"datetime":"2026-11-10T10:00:00Z","tags":[],"postings":[${postings(
                  List(P(w.mono, w.uah, "-250"), P(w.cafe, w.uah, "250"))
                )}]}"""
            )
            _ <- c.delete(s"/api/entries/${id(gone)}?version=1")
            r <- totals(c, Nov)
          } yield assertTrue(rows(r, w) == List("Кафе:UAH:250"))
        },
        test("Local date decides the period") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "10", "2026-11-30T22:30:00Z")
            dec    <- totals(c, "from=2026-12-01&to=2026-12-31")
            nov    <- totals(c, Nov)
          } yield assertTrue(rows(dec, w) == List("Продукти:UAH:10"), rows(nov, w).isEmpty)
        },
        test("A period holds its first instant and not the one after its last") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "1", "2026-10-31T21:59:59Z")
            _      <- spend(c, w, w.groceries, "10", "2026-10-31T22:00:00Z")
            _      <- spend(c, w, w.groceries, "100", "2026-11-30T21:59:59Z")
            _      <- spend(c, w, w.groceries, "1000", "2026-11-30T22:00:00Z")
            nov    <- totals(c, Nov)
          } yield assertTrue(rows(nov, w) == List("Продукти:UAH:110"))
        },
        test("The wallet's zone decides, not Kyiv") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            _      <- c.setZone("America/New_York")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "10", "2026-12-01T03:00:00Z")
            dec    <- totals(c, "from=2026-12-01&to=2026-12-31")
            nov    <- totals(c, Nov)
          } yield assertTrue(rows(dec, w).isEmpty, rows(nov, w) == List("Продукти:UAH:10"))
        },
        test("Retired categories and folders of categories") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.cafe, "40")
            _      <- spend(c, w, w.groceries, "60")
            _      <- spend(c, w, w.travel, "7")
            _      <- c.post(s"/api/accounts/${w.cafe}/retire")
            all    <- totals(c, Nov)
            food   <- totals(c, s"$Nov&folder=${w.food}")
          } yield assertTrue(
            rows(all, w).toSet == Set("Кафе:UAH:40", "Продукти:UAH:60", "Подорожі:UAH:7"),
            rows(food, w).toSet == Set("Кафе:UAH:40", "Продукти:UAH:60")
          )
        },
        test("Unsorted and other system accounts are not categories") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-100"), P(w.unsorted, w.uah, "100")))
            plain  <- totals(c, Nov)
            named  <- totals(c, s"$Nov&category=${w.unsorted}&category=${w.mono}")
          } yield assertTrue(plain.status == Status.Ok, rows(plain, w).isEmpty, rows(named, w).isEmpty)
        },
        test("Other wallets") {
          for {
            routes       <- TestApp.routes()
            alice        <- member(routes, "alice")
            bob          <- member(routes, "bob")
            wa           <- world(alice)
            wb           <- world(bob)
            _            <- spend(alice, wa, wa.groceries, "10")
            _            <- spend(bob, wb, wb.groceries, "5000")
            _            <- spend(bob, wb, wb.travel, "1")
            own          <- totals(alice, Nov)
            theirs       <- totals(alice, s"$Nov&category=${wb.groceries}")
            theirsFolder <- totals(alice, s"$Nov&folder=${wb.food}")
          } yield assertTrue(
            rows(own, wa) == List("Продукти:UAH:10"),
            theirs.status == Status.Ok,
            objects(theirs.at("rows")).isEmpty,
            theirsFolder.status == Status.Ok,
            objects(theirsFolder.at("rows")).isEmpty
          )
        },
        test("A filter that matches nothing is an empty answer") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "10")
            r      <- totals(c, s"$Nov&folder=1&compare=previous")
          } yield assertTrue(
            r.status == Status.Ok,
            objects(r.at("rows")).isEmpty,
            span(r, "compared").contains((Some("2026-10-01"), Some("2026-10-31")))
          )
        }
      ),
      suite("Counted postings")(
        test("One line of a split receipt") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-1000"), P(w.groceries, w.uah, "700"), P(w.household, w.uah, "300")))
            r      <- totals(c, s"$Nov&category=${w.household}")
          } yield assertTrue(rows(r, w) == List("Побут:UAH:300"))
        },
        test("Spending from chosen accounts") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-1000"), P(w.groceries, w.uah, "700"), P(w.household, w.uah, "300")))
            _      <- entry(c, List(P(w.privat, w.uah, "-500"), P(w.groceries, w.uah, "500")))
            r      <- totals(c, s"$Nov&account=${w.mono}")
          } yield assertTrue(rows(r, w).toSet == Set("Продукти:UAH:700", "Побут:UAH:300"))
        },
        test("Subject on one line") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-1000"), P(w.repair, w.uah, "600", Some(w.flat)), P(w.groceries, w.uah, "400")))
            r      <- totals(c, s"$Nov&subject=${w.flat}")
          } yield assertTrue(rows(r, w) == List("Ремонт:UAH:600"))
        },
        test("Tag on the entry or on the line") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-2300"), P(w.cafe, w.uah, "300"), P(w.hotel, w.uah, "2000")), tags = List("trip=lviv"))
            _      <- entry(
              c,
              List(P(w.mono, w.uah, "-500"), P(w.cafe, w.uah, "100", tags = List("trip=lviv")), P(w.groceries, w.uah, "400")),
              "2026-11-11T10:00:00Z"
            )
            r <- totals(c, s"$Nov&tag=${enc("trip=lviv")}")
          } yield assertTrue(rows(r, w).toSet == Set("Кафе:UAH:400", "Готель:UAH:2000"))
        },
        test("Assets and amount apply to the posting itself") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(
              c,
              List(P(w.mono, w.uah, "-700"), P(w.mono, w.eur, "-20"), P(w.groceries, w.uah, "700"), P(w.travel, w.eur, "20"))
            )
            eur   <- totals(c, s"$Nov&asset=${w.eur}")
            big   <- totals(c, s"$Nov&amountMin=100")
            small <- totals(c, s"$Nov&amountMax=100")
          } yield assertTrue(
            rows(eur, w) == List("Подорожі:EUR:20"),
            rows(big, w) == List("Продукти:UAH:700"),
            rows(small, w) == List("Подорожі:EUR:20")
          )
        },
        test("Search, kind and period select entries, not lines") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- c.post(
              "/api/entries",
              s"""{"datetime":"2026-11-10T10:00:00Z","description":"Сільпо","kind":"Spending","tags":[],"postings":[${postings(
                  List(P(w.mono, w.uah, "-1000"), P(w.groceries, w.uah, "700"), P(w.household, w.uah, "300"))
                )}]}"""
            )
            r    <- totals(c, s"$Nov&q=${enc("сільпо")}&kind=Spending")
            none <- totals(c, s"$Nov&q=${enc("атб")}")
          } yield assertTrue(rows(r, w).toSet == Set("Продукти:UAH:700", "Побут:UAH:300"), rows(none, w).isEmpty)
        }
      ),
      suite("Comparison period")(
        test("This month against the same days of the last one") {
          for {
            _      <- TestClock.setTime(Instant.parse("2026-12-13T09:00:00Z"))
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "1000", "2026-12-05T10:00:00Z")
            _      <- spend(c, w, w.groceries, "800", "2026-11-12T10:00:00Z")
            _      <- spend(c, w, w.groceries, "5000", "2026-11-20T10:00:00Z")
            r      <- totals(c, "period=this-month&compare=previous")
          } yield assertTrue(
            span(r, "period").contains((Some("2026-12-01"), Some("2026-12-13"))),
            span(r, "compared").contains((Some("2026-11-01"), Some("2026-11-13"))),
            rows(r, w) == List("Продукти:UAH:1000:800")
          )
        },
        test("The last 12 months against the same days a year before") {
          for {
            _      <- TestClock.setTime(Instant.parse("2026-12-13T09:00:00Z"))
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "1000", "2026-02-05T10:00:00Z")
            _      <- spend(c, w, w.groceries, "100", "2025-11-20T10:00:00Z")
            _      <- spend(c, w, w.groceries, "800", "2025-03-12T10:00:00Z")
            _      <- spend(c, w, w.groceries, "5000", "2024-12-31T10:00:00Z")
            r      <- totals(c, "period=last-12-months&compare=previous")
          } yield assertTrue(
            span(r, "period").contains((Some("2026-01-01"), Some("2026-12-13"))),
            span(r, "compared").contains((Some("2025-01-01"), Some("2025-12-13"))),
            rows(r, w) == List("Продукти:UAH:1000:900")
          )
        },
        test("Shorter previous month") {
          for {
            _      <- TestClock.setTime(Instant.parse("2026-03-31T09:00:00Z"))
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            _      <- c.setZone("UTC")
            r      <- totals(c, "period=this-month&compare=previous")
          } yield assertTrue(
            span(r, "period").contains((Some("2026-03-01"), Some("2026-03-31"))),
            span(r, "compared").contains((Some("2026-02-01"), Some("2026-02-28")))
          )
        },
        test("The clock is read in the wallet's zone") {
          for {
            _      <- TestClock.setTime(Instant.parse("2026-12-13T23:30:00Z"))
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            r      <- totals(c, "period=today&compare=previous")
          } yield assertTrue(
            span(r, "period").contains((Some("2026-12-14"), Some("2026-12-14"))),
            span(r, "compared").contains((Some("2026-12-13"), Some("2026-12-13")))
          )
        },
        test("Whole months and other ranges") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            months <- totals(c, "from=2026-10-01&to=2026-11-30&compare=previous")
            days   <- totals(c, "from=2026-11-10&to=2026-11-19&compare=previous")
          } yield assertTrue(
            span(months, "compared").contains((Some("2026-08-01"), Some("2026-09-30"))),
            span(days, "compared").contains((Some("2026-10-31"), Some("2026-11-09")))
          )
        },
        test("Category only in the compared period") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.gifts, "900")
            _      <- spend(c, w, w.groceries, "50", "2026-12-02T10:00:00Z")
            r      <- totals(c, "from=2026-12-01&to=2026-12-31&compareFrom=2026-11-01&compareTo=2026-11-30")
          } yield assertTrue(
            rows(r, w).toSet == Set("Подарунки:UAH:0:900", "Продукти:UAH:50:0"),
            span(r, "compared").contains((Some("2026-11-01"), Some("2026-11-30")))
          )
        },
        test("The compared period uses the same filter") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-1000"), P(w.groceries, w.uah, "700"), P(w.household, w.uah, "300")), "2026-11-10T10:00:00Z")
            _      <- entry(c, List(P(w.privat, w.uah, "-500"), P(w.groceries, w.uah, "500")), "2026-11-11T10:00:00Z")
            _      <- entry(c, List(P(w.mono, w.uah, "-400"), P(w.groceries, w.uah, "400")), "2026-12-04T10:00:00Z")
            r      <- totals(c, s"from=2026-12-01&to=2026-12-31&compare=previous&account=${w.mono}")
          } yield assertTrue(rows(r, w).toSet == Set("Продукти:UAH:400:700", "Побут:UAH:0:300"))
        },
        test("No period or an open end has no previous period") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "10")
            none   <- totals(c, "compare=previous")
            open   <- totals(c, "from=2026-11-01&compare=previous")
            until  <- totals(c, "to=2026-11-30&compare=previous")
          } yield assertTrue(
            none.status == Status.Ok,
            span(none, "period").contains((None, None)),
            none.at("compared").contains(Json.Null),
            rows(none, w) == List("Продукти:UAH:10"),
            open.status == Status.Ok && open.at("compared").contains(Json.Null) && span(open, "period").contains((Some("2026-11-01"), None)),
            until.status == Status.Ok && until.at("compared").contains(Json.Null) && span(until, "period").contains((None, Some("2026-11-30")))
          )
        },
        test("Chosen dates compare with an open period") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- spend(c, w, w.groceries, "10")
            _      <- spend(c, w, w.groceries, "3", "2026-01-10T10:00:00Z")
            r      <- totals(c, "compareFrom=2026-01-01&compareTo=2026-01-31")
          } yield assertTrue(rows(r, w) == List("Продукти:UAH:13:3"), span(r, "compared").contains((Some("2026-01-01"), Some("2026-01-31"))))
        },
        test("Invalid comparison") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            both   <- totals(c, "compare=previous&compareFrom=2026-11-01&amountMin=-5")
            alone  <- totals(c, "compareTo=2026-11-01")
            order  <- totals(c, "compareFrom=2026-11-02&compareTo=2026-11-01")
            none   <- totals(c, "compare=none")
            format <- totals(c, "compareFrom=2026-1-1&compareTo=%2B300000-01-01")
          } yield assertTrue(
            both.status == Status.BadRequest,
            both.str("error").contains("ValidationFailed"),
            violated(both).toSet == Set("compareFrom", "compareTo", "amountMin"),
            violated(alone) == List("compareFrom"),
            violated(order) == List("compareTo"),
            violated(none) == List("compare"),
            violated(format).toSet == Set("compareFrom", "compareTo")
          )
        },
        test("Filter violations are reported with the comparison") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            r      <- totals(c, "period=nope&from=2026-11-01&compare=previous&compareTo=2026-11-01")
          } yield assertTrue(r.status == Status.BadRequest, violated(r).toSet == Set("period", "from", "compareTo", "compareFrom"))
        },
        test("Only members of the wallet are served") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            _      <- c.forget
            r      <- totals(c, Nov)
          } yield assertTrue(r.status == Status.Unauthorized)
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
