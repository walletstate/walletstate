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

object AnalyticsGroupingsSpec extends ZIOSpecDefault {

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

  private def post(c: TestApp.Caller, path: String, body: String): Task[String] = c.post(path, body).map(id)

  private def account(c: TestApp.Caller, tpe: String, name: String, folder: Option[String] = None): Task[String] =
    post(
      c,
      "/api/accounts",
      s"""{"type":"$tpe","folder":${folder.fold("null")(f => s"\"$f\"")},"name":"$name","supportedAssets":[],"tags":[]}"""
    )

  private final case class W(
      uah: String,
      eur: String,
      gbp: String,
      mono: String,
      privat: String,
      cash: String,
      capital: String,
      groceries: String,
      household: String,
      fees: String,
      clothes: String,
      cafe: String,
      travel: String,
      restaurants: String,
      tax: String,
      repair: String,
      gifts: String,
      salary: String,
      rent: String,
      flat: String,
      cabin: String,
      conversion: String,
      unsorted: String,
      food: String
  ) {
    val accounts: Map[String, String] = Map(
      mono        -> "Mono Black",
      privat      -> "Privat",
      cash        -> "Готівка",
      capital     -> "Капітал",
      conversion  -> "Conversion",
      unsorted    -> "Unsorted",
      groceries   -> "Продукти",
      household   -> "Побут",
      fees        -> "Комісії",
      clothes     -> "Одяг",
      cafe        -> "Кафе",
      travel      -> "Подорожі",
      restaurants -> "Ресторани",
      tax         -> "Податки",
      repair      -> "Ремонт",
      gifts       -> "Подарунки",
      salary      -> "Зарплата",
      rent        -> "Оренда"
    )
    val assets: Map[String, String]   = Map(uah -> "UAH", eur -> "EUR", gbp -> "GBP")
    val subjects: Map[String, String] = Map(flat -> "Квартира", cabin -> "Дача")
    val incomes: Set[String]          = Set(salary, rent)
  }

  private def world(c: TestApp.Caller): Task[W] =
    for {
      uah    <- post(c, "/api/assets", """{"type":"Fiat","ticker":"UAH","name":"UAH","identifiers":[]}""")
      eur    <- post(c, "/api/assets", """{"type":"Fiat","ticker":"EUR","name":"EUR","identifiers":[]}""")
      gbp    <- post(c, "/api/assets", """{"type":"Fiat","ticker":"GBP","name":"GBP","identifiers":[]}""")
      banks  <- post(c, "/api/folders", """{"kind":"Accounts","parent":null,"name":"MonoBank"}""")
      mono   <- account(c, "Asset", "Mono Black", Some(banks))
      privat <- account(c, "Asset", "Privat")
      cash   <- account(c, "Asset", "Готівка")
      equity <- account(c, "Equity", "Капітал")
      food   <- post(c, "/api/folders", """{"kind":"Expense","parent":null,"name":"Їжа"}""")
      groc   <- account(c, "Expense", "Продукти", Some(food))
      house  <- account(c, "Expense", "Побут")
      fees   <- account(c, "Expense", "Комісії")
      cloth  <- account(c, "Expense", "Одяг")
      cafe   <- account(c, "Expense", "Кафе", Some(food))
      travel <- account(c, "Expense", "Подорожі")
      rest   <- account(c, "Expense", "Ресторани", Some(food))
      tax    <- account(c, "Expense", "Податки")
      repair <- account(c, "Expense", "Ремонт")
      gifts  <- account(c, "Expense", "Подарунки")
      salary <- account(c, "Income", "Зарплата")
      rent   <- account(c, "Income", "Оренда")
      flat   <- post(c, "/api/subjects", """{"name":"Квартира","tags":[]}""")
      cabin  <- post(c, "/api/subjects", """{"name":"Дача","tags":[]}""")
      system <- c.get("/api/accounts")
      sys = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield W(
      uah,
      eur,
      gbp,
      mono,
      privat,
      cash,
      equity,
      groc,
      house,
      fees,
      cloth,
      cafe,
      travel,
      rest,
      tax,
      repair,
      gifts,
      salary,
      rent,
      flat,
      cabin,
      sys("Conversion"),
      sys("Unsorted"),
      food
    )

  private final case class P(account: String, asset: String, amount: String, subject: Option[String] = None, tags: List[String] = Nil)

  private def postings(ps: List[P]): String =
    ps.map(p =>
      s"""{"account":"${p.account}","asset":"${p.asset}","amount":"${p.amount}","subject":${p.subject.fold("null")(s => s"\"$s\"")},"tags":${tagJson(
          p.tags
        )}}"""
    ).mkString(",")

  private def entry(c: TestApp.Caller, ps: List[P], at: String = "2026-11-10T10:00:00Z", extra: String = "") =
    c.post("/api/entries", s"""{"datetime":"$at",$extra"tags":[],"postings":[${postings(ps)}]}""")

  private def byAccount(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/accounts?$params")

  private def bySubject(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/subjects?$params")

  private def byCategory(c: TestApp.Caller, params: String) = c.get(s"/api/analytics/categories?$params")

  private def number(o: Json.Obj, key: String): Option[String] = o.get(key).collect { case Json.Str(s) =>
    BigDecimal(s).bigDecimal.stripTrailingZeros.toPlainString
  }

  private def accountRows(r: TestResponse, w: W): List[String] =
    objects(r.at("rows")).map { o =>
      val who      = field(o, "account").fold("-")(w.accounts)
      val compared = number(o, "comparedAmount").fold("")(c => s":$c")
      s"${field(o, "source").get}:$who:${field(o, "type").get}:${w.assets(field(o, "asset").get)}:${number(o, "amount").get}$compared"
    }

  private def subjectRows(r: TestResponse, w: W): List[String] =
    objects(r.at("rows")).map { o =>
      val who      = field(o, "subject").fold("-")(w.subjects)
      val compared = number(o, "comparedAmount").fold("")(c => s":$c")
      s"$who:${field(o, "type").get}:${w.assets(field(o, "asset").get)}:${number(o, "amount").get}$compared"
    }

  // The sums per type and asset, in the period (false) or the compared one (true), zero sums left out.
  private def sums(rows: List[Json.Obj], typeOf: Json.Obj => String, compared: Boolean): Map[(String, String), BigDecimal] =
    rows
      .flatMap(o => (if (compared) field(o, "comparedAmount") else field(o, "amount")).map(a => (typeOf(o), field(o, "asset").get) -> BigDecimal(a)))
      .groupMapReduce(_._1)(_._2)(_ + _)
      .filter(_._2.signum != 0)

  private def addUp(c: TestApp.Caller, w: W, params: String) =
    for {
      cat <- byCategory(c, params)
      acc <- byAccount(c, params)
      sub <- bySubject(c, params)
      cr      = objects(cat.at("rows"))
      catType = (o: Json.Obj) => if (w.incomes.contains(field(o, "category").get)) "Income" else "Expense"
      typeOf  = (o: Json.Obj) => field(o, "type").get
      same    = (compared: Boolean) =>
        sums(cr, catType, compared) == sums(objects(acc.at("rows")), typeOf, compared) &&
          sums(cr, catType, compared) == sums(objects(sub.at("rows")), typeOf, compared)
    } yield (cat.status == Status.Ok && acc.status == Status.Ok && sub.status == Status.Ok, same(false), same(true), cr.nonEmpty, acc.body)

  private def scenario[A](name: String)(run: (TestApp.Caller, W) => Task[A])(check: (A, W) => TestResult) =
    test(name) {
      for {
        routes <- TestApp.routes()
        c      <- member(routes, "alice")
        w      <- world(c)
        a      <- run(c, w)
      } yield check(a, w)
    }

  private val Nov = "from=2026-11-01&to=2026-11-30"

  // Every scenario of «Account of a sum» in November and the compared October, in three assets, one of them without a price.
  private def everything(c: TestApp.Caller, w: W) = {
    val m = "2026-11-10T10:00:00Z"
    for {
      _ <- c.post(
        "/api/entries",
        s"""{"datetime":"$m","description":"Сільпо","kind":"Spending","tags":${tagJson(List("shop=silpo"))},"postings":[${postings(
            List(P(w.mono, w.uah, "-1000"), P(w.groceries, w.uah, "700", Some(w.flat)), P(w.household, w.uah, "300", tags = List("big=yes")))
          )}]}"""
      )
      _ <- entry(c, List(P(w.mono, w.uah, "-1010"), P(w.privat, w.uah, "1000"), P(w.fees, w.uah, "10")), m)
      _ <- entry(c, List(P(w.salary, w.uah, "-40000"), P(w.tax, w.uah, "8000"), P(w.mono, w.uah, "32000")), "2026-11-05T10:00:00Z")
      _ <- entry(c, List(P(w.mono, w.uah, "-5000"), P(w.conversion, w.uah, "5000"), P(w.conversion, w.eur, "-100"), P(w.travel, w.eur, "100")), m)
      _ <- entry(c, List(P(w.clothes, w.uah, "-500"), P(w.mono, w.uah, "500")), "2026-11-12T10:00:00Z")
      _ <- entry(c, List(P(w.mono, w.uah, "-600"), P(w.cash, w.uah, "-400"), P(w.restaurants, w.uah, "1000", Some(w.cabin))), "2026-11-13T10:00:00Z")
      _ <- entry(c, List(P(w.unsorted, w.uah, "-200"), P(w.cafe, w.uah, "200")), "2026-11-14T10:00:00Z")
      _ <- entry(c, List(P(w.privat, w.gbp, "-30"), P(w.travel, w.gbp, "30")), "2026-11-15T10:00:00Z")
      _ <- entry(
        c,
        List(P(w.privat, w.uah, "-100"), P(w.privat, w.uah, "100"), P(w.mono, w.uah, "-200"), P(w.cafe, w.uah, "200")),
        "2026-11-16T10:00:00Z"
      )
      _ <- entry(
        c,
        List(
          P(w.mono, w.uah, "-300"),
          P(w.mono, w.eur, "-10"),
          P(w.conversion, w.uah, "300"),
          P(w.conversion, w.eur, "10"),
          P(w.conversion, w.gbp, "-5"),
          P(w.gifts, w.gbp, "5")
        ),
        "2026-11-17T10:00:00Z"
      )
      _ <- entry(c, List(P(w.rent, w.uah, "-15000", Some(w.flat)), P(w.mono, w.uah, "15000")), "2026-11-18T10:00:00Z")
      _ <- entry(c, List(P(w.capital, w.uah, "-70"), P(w.repair, w.uah, "70", Some(w.flat))), "2026-11-19T10:00:00Z")
      _ <- entry(c, List(P(w.privat, w.uah, "-900"), P(w.cafe, w.uah, "900")), "2026-10-10T10:00:00Z")
      _ <- entry(c, List(P(w.mono, w.uah, "-400"), P(w.groceries, w.uah, "400", Some(w.cabin))), "2026-10-11T10:00:00Z")
      _ <- entry(c, List(P(w.mono, w.eur, "-20"), P(w.travel, w.eur, "20")), "2026-10-12T10:00:00Z")
      _ <- c.post("/api/prices", s"""{"base":"${w.eur}","quote":"${w.uah}","at":"2026-10-01T08:00:00Z","value":"40"}""")
    } yield ()
  }

  def spec =
    (suite("Analytics groupings")(
      suite("Account of a sum")(
        scenario("Paid from one account")((c, w) =>
          entry(c, List(P(w.mono, w.uah, "-1000"), P(w.groceries, w.uah, "700"), P(w.household, w.uah, "300"))) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Expense:UAH:1000"))),
        scenario("Fee of a transfer")((c, w) =>
          entry(c, List(P(w.mono, w.uah, "-1010"), P(w.privat, w.uah, "1000"), P(w.fees, w.uah, "10"))) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Expense:UAH:10"))),
        scenario("Tax taken from income")((c, w) =>
          entry(c, List(P(w.salary, w.uah, "-40000"), P(w.tax, w.uah, "8000"), P(w.mono, w.uah, "32000"))) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Income:UAH:-40000", "Account:Mono Black:Expense:UAH:8000"))),
        scenario("Paid in another currency")((c, w) =>
          entry(c, List(P(w.mono, w.uah, "-5000"), P(w.conversion, w.uah, "5000"), P(w.conversion, w.eur, "-100"), P(w.travel, w.eur, "100"))) *>
            byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Expense:EUR:100"))),
        scenario("Refund")((c, w) =>
          entry(c, List(P(w.clothes, w.uah, "-500"), P(w.mono, w.uah, "500"))) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Expense:UAH:-500"))),
        scenario("Paid from two accounts")((c, w) =>
          entry(c, List(P(w.mono, w.uah, "-600"), P(w.cash, w.uah, "-400"), P(w.restaurants, w.uah, "1000"))) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Several:-:Expense:UAH:1000"))),
        scenario("No account of the wallet's own")((c, w) =>
          entry(c, List(P(w.unsorted, w.uah, "-200"), P(w.cafe, w.uah, "200"))) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("None:-:Expense:UAH:200"))),
        scenario("An account whose postings net to zero in the asset is not the payer")((c, w) =>
          entry(c, List(P(w.privat, w.uah, "-100"), P(w.privat, w.uah, "100"), P(w.mono, w.uah, "-200"), P(w.cafe, w.uah, "200"))) *>
            byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Expense:UAH:200"))),
        scenario("Accounts that net to zero everywhere are all there is")((c, w) =>
          entry(c, List(P(w.privat, w.uah, "-100"), P(w.privat, w.uah, "100"), P(w.unsorted, w.uah, "-5"), P(w.cafe, w.uah, "5"))) *>
            byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Privat:Expense:UAH:5"))),
        scenario("The same account in two assets is counted once")((c, w) =>
          entry(
            c,
            List(
              P(w.mono, w.uah, "-300"),
              P(w.mono, w.eur, "-10"),
              P(w.conversion, w.uah, "300"),
              P(w.conversion, w.eur, "10"),
              P(w.conversion, w.gbp, "-5"),
              P(w.gifts, w.gbp, "5")
            )
          ) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Expense:GBP:5"))),
        scenario("Equity account of the member is a candidate, a system account never")((c, w) =>
          entry(c, List(P(w.capital, w.uah, "-70"), P(w.repair, w.uah, "70"))) *>
            entry(c, List(P(w.conversion, w.uah, "-9"), P(w.cafe, w.uah, "9"))) *> byAccount(c, Nov)
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Капітал:Expense:UAH:70", "None:-:Expense:UAH:9"))),
        scenario("Candidates come from every posting of the entry, not only the filtered ones")((c, w) =>
          for {
            _ <- entry(
              c,
              List(P(w.mono, w.uah, "-1000"), P(w.groceries, w.uah, "700", Some(w.flat)), P(w.household, w.uah, "300", tags = List("big=yes")))
            )
            category <- byAccount(c, s"$Nov&category=${w.household}")
            subject  <- byAccount(c, s"$Nov&subject=${w.flat}")
            tag      <- byAccount(c, s"$Nov&tag=${enc("big=yes")}")
            amount   <- byAccount(c, s"$Nov&amountMax=400")
            asset    <- byAccount(c, s"$Nov&asset=${w.uah}")
          } yield (accountRows(category, w), accountRows(subject, w), accountRows(tag, w), accountRows(amount, w), accountRows(asset, w))
        )((r, _) =>
          assertTrue(
            r._1 == List("Account:Mono Black:Expense:UAH:300"),
            r._2 == List("Account:Mono Black:Expense:UAH:700"),
            r._3 == List("Account:Mono Black:Expense:UAH:300"),
            r._4 == List("Account:Mono Black:Expense:UAH:300"),
            r._5 == List("Account:Mono Black:Expense:UAH:1000")
          )
        ),
        scenario("Sources are ordered accounts, several, none, then by account, type and asset")((c, w) =>
          everything(c, w) *> byAccount(c, Nov)
        )((r, w) => {
          val rows    = accountRows(r, w)
          val sources = rows.map(_.takeWhile(_ != ':'))
          assertTrue(
            sources == sources.sortBy(Map("Account" -> 0, "Several" -> 1, "None" -> 2)),
            rows.distinct.size == rows.size,
            rows.contains("Several:-:Expense:UAH:1000"),
            rows.contains("None:-:Expense:UAH:200")
          )
        })
      ),
      suite("Totals by account")(
        scenario("Adds up to the categories")((c, w) =>
          for {
            _ <- everything(c, w)
            filters = List(
              Nov,
              "from=2026-10-01&to=2026-11-30",
              s"$Nov&q=${enc("сільпо")}",
              s"$Nov&kind=Spending",
              s"$Nov&account=${w.mono}",
              s"$Nov&category=${w.household}&category=${w.cafe}",
              s"$Nov&asset=${w.eur}",
              s"$Nov&asset=${w.uah}&asset=${w.gbp}",
              s"$Nov&subject=${w.flat}",
              s"$Nov&folder=${w.food}",
              s"$Nov&tag=${enc("shop=silpo")}",
              s"$Nov&tag=${enc("big=yes")}",
              s"$Nov&amountMin=500",
              s"$Nov&amountMax=300",
              s"$Nov&account=${w.cash}&subject=${w.cabin}&amountMin=1"
            )
            plain      <- ZIO.foreach(filters)(f => addUp(c, w, f).map(f -> _))
            withIn     <- ZIO.foreach(filters)(f => addUp(c, w, s"$f&in=${w.uah}").map(s"$f&in" -> _))
            compared   <- ZIO.foreach(filters)(f => addUp(c, w, s"$f&compare=previous").map(s"$f&cmp" -> _))
            comparedIn <- ZIO.foreach(filters)(f => addUp(c, w, s"$f&compareFrom=2026-10-01&compareTo=2026-10-31&in=${w.uah}").map(s"$f&cmpin" -> _))
          } yield plain ++ withIn ++ compared ++ comparedIn
        )((rs, _) => assertTrue(rs.filterNot((_, r) => r._1 && r._2 && r._3).map(_._1) == Nil, rs.filterNot((_, r) => r._4).map(_._1) == Nil)),
        scenario("Account only in the compared period")((c, w) =>
          entry(c, List(P(w.privat, w.uah, "-900"), P(w.cafe, w.uah, "900")), "2026-11-10T10:00:00Z") *>
            entry(c, List(P(w.mono, w.uah, "-50"), P(w.cafe, w.uah, "50")), "2026-12-02T10:00:00Z") *>
            byAccount(c, "from=2026-12-01&to=2026-12-31&compareFrom=2026-11-01&compareTo=2026-11-30")
        )((r, w) => assertTrue(accountRows(r, w) == List("Account:Mono Black:Expense:UAH:50:0", "Account:Privat:Expense:UAH:0:900"))),
        scenario("Converted sums are in one currency, what has no price stays apart")((c, w) =>
          everything(c, w) *> byAccount(c, s"$Nov&in=${w.uah}&compare=previous")
        )((r, w) => {
          val rows = accountRows(r, w)
          assertTrue(rows.exists(_.contains(":Expense:UAH:")), rows.exists(_.contains(":GBP:")), !rows.exists(_.contains(":EUR:")))
        }),
        test("Totals by account of another wallet") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            wa     <- world(alice)
            wb     <- world(bob)
            _      <- entry(alice, List(P(wa.mono, wa.uah, "-10"), P(wa.cafe, wa.uah, "10")))
            _      <- entry(bob, List(P(wb.mono, wb.uah, "-5000"), P(wb.cafe, wb.uah, "5000")))
            theirs <- byAccount(alice, s"$Nov&account=${wb.mono}")
            own    <- byAccount(alice, Nov)
          } yield assertTrue(
            theirs.status == Status.Ok,
            objects(theirs.at("rows")).isEmpty,
            accountRows(own, wa) == List("Account:Mono Black:Expense:UAH:10")
          )
        },
        test("Errors are declared and violations are reported together") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            _      <- world(alice)
            wb     <- world(bob)
            bad    <- byAccount(alice, "period=nope&from=2026-11-01&compare=previous&compareTo=2026-11-01&in=abc&amountMin=-1")
            lost   <- byAccount(alice, s"$Nov&in=${wb.uah}")
            _      <- alice.forget
            anon   <- byAccount(alice, Nov)
          } yield assertTrue(
            bad.status == Status.BadRequest,
            bad.str("error").contains("ValidationFailed"),
            violated(bad).toSet == Set("period", "from", "compareTo", "compareFrom", "in", "amountMin"),
            lost.status == Status.NotFound,
            lost.str("error").contains("AssetNotFound"),
            anon.status == Status.Unauthorized
          )
        }
      ),
      suite("Totals by subject")(
        scenario("Lines with and without a subject")((c, w) =>
          entry(c, List(P(w.mono, w.uah, "-1000"), P(w.repair, w.uah, "600", Some(w.flat)), P(w.groceries, w.uah, "400"))) *> bySubject(c, Nov)
        )((r, w) => assertTrue(subjectRows(r, w) == List("Квартира:Expense:UAH:600", "-:Expense:UAH:400"))),
        scenario("A subject that earns and costs")((c, w) =>
          entry(c, List(P(w.rent, w.uah, "-15000", Some(w.flat)), P(w.mono, w.uah, "15000"))) *>
            entry(c, List(P(w.mono, w.uah, "-600"), P(w.repair, w.uah, "600", Some(w.flat))), "2026-11-11T10:00:00Z") *> bySubject(c, Nov)
        )((r, w) => assertTrue(subjectRows(r, w) == List("Квартира:Income:UAH:-15000", "Квартира:Expense:UAH:600"))),
        scenario("A subject on another posting does not count")((c, w) =>
          entry(c, List(P(w.mono, w.uah, "-100", Some(w.flat)), P(w.cafe, w.uah, "100"))) *> bySubject(c, Nov)
        )((r, w) => assertTrue(subjectRows(r, w) == List("-:Expense:UAH:100"))),
        scenario("Subjects are ordered with those without one last")((c, w) =>
          everything(c, w) *> bySubject(c, Nov)
        )((r, w) => {
          val rows = subjectRows(r, w)
          assertTrue(rows.last.startsWith("-:"), rows.count(_.startsWith("-:")) >= 1, rows.distinct.size == rows.size)
        }),
        scenario("Adds up to the categories and compares")((c, w) =>
          everything(c, w) *> bySubject(c, s"$Nov&compare=previous&in=${w.uah}")
        )((r, w) =>
          assertTrue(r.status == Status.Ok, subjectRows(r, w).exists(_.startsWith("Дача:")), subjectRows(r, w).exists(_.startsWith("Квартира:")))
        ),
        test("Totals by subject of another wallet") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            wa     <- world(alice)
            wb     <- world(bob)
            _      <- entry(alice, List(P(wa.mono, wa.uah, "-10"), P(wa.cafe, wa.uah, "10")))
            _      <- entry(bob, List(P(wb.mono, wb.uah, "-5"), P(wb.cafe, wb.uah, "5", Some(wb.flat))))
            theirs <- bySubject(alice, s"$Nov&subject=${wb.flat}")
          } yield assertTrue(theirs.status == Status.Ok, objects(theirs.at("rows")).isEmpty)
        },
        test("Errors are declared and violations are reported together") {
          for {
            routes <- TestApp.routes()
            alice  <- member(routes, "alice")
            bob    <- member(routes, "bob")
            _      <- world(alice)
            wb     <- world(bob)
            bad    <- bySubject(alice, "period=nope&compare=previous&compareFrom=2026-11-01&in=abc")
            lost   <- bySubject(alice, s"$Nov&in=${wb.uah}")
            _      <- alice.forget
            anon   <- bySubject(alice, Nov)
          } yield assertTrue(
            bad.status == Status.BadRequest,
            bad.str("error").contains("ValidationFailed"),
            violated(bad).toSet == Set("period", "compareFrom", "compareTo", "in"),
            lost.status == Status.NotFound,
            lost.str("error").contains("AssetNotFound"),
            anon.status == Status.Unauthorized
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
