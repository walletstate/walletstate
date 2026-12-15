package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object EntriesSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def dec(s: String): BigDecimal = BigDecimal(s)

  // "account asset amount" of every posting of an entry
  private def lines(j: Option[Json]): List[String] =
    objects(j.flatMap { case o: Json.Obj => o.get("postings"); case _ => None }).map(p =>
      s"${field(p, "account").get} ${field(p, "asset").get} ${dec(field(p, "amount").get).bigDecimal.toPlainString}"
    )

  private def entryLines(r: TestResponse): List[String] = lines(Some(r.json))

  private def rows(r: TestResponse): List[Json.Obj] = objects(r.at("items"))

  private def amounts(r: TestResponse, key: String = "balance"): List[BigDecimal] = rows(r).flatMap(field(_, key)).map(dec)

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private val Header = """"tags":[]"""

  private def posting(account: String, asset: String, amount: String): String =
    s"""{"account":"$account","asset":"$asset","amount":"$amount","tags":[]}"""

  private def body(
      postings: List[(String, String, String)],
      at: String = "2026-03-10T10:00:00Z",
      kind: Option[String] = None,
      description: Option[String] = None,
      version: Option[Int] = None
  ): String = {
    val k = kind.fold("")(k => s""","kind":"$k"""")
    val d = description.fold("")(d => s""","description":"$d"""")
    val v = version.fold("")(v => s""","version":$v""")
    s"""{"datetime":"$at",$Header$k$d$v,"postings":[${postings.map(posting.tupled).mkString(",")}]}"""
  }

  private def create(c: TestApp.Caller, postings: List[(String, String, String)], at: String = "2026-03-10T10:00:00Z", kind: Option[String] = None) =
    c.post("/api/entries", body(postings, at, kind))

  private def simple(c: TestApp.Caller, form: String) = c.post("/api/entries/simple", simpleBody(form))

  private def simpleBody(form: String, at: String = "2026-03-10T10:00:00Z", version: Option[Int] = None): String = {
    val v = version.fold("")(v => s""","version":$v""")
    s"""{"datetime":"$at",$Header,"form":$form$v}"""
  }

  private def spending(account: String, category: String, asset: String, amount: String) =
    s"""{"kind":"Spending","account":"$account","category":"$category","asset":"$asset","amount":"$amount"}"""

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      u <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w), u.str("user", "id").getOrElse(throw new IllegalStateException(u.body)))

  private def fixture = TestApp.routes()

  private final case class World(
      uah: String,
      usd: String,
      mono: String,
      cash: String,
      groceries: String,
      salary: String,
      fees: String,
      conversion: String,
      opening: String
  )

  private def world(c: TestApp.Caller): Task[World] = {
    def asset(t: String) = c.post("/api/assets", s"""{"type":"Fiat","ticker":"$t","name":"$t","identifiers":[]}""").map(id)
    def account(tpe: String, name: String, assets: List[String] = Nil) =
      c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""").map(id)
    for {
      uah    <- asset("UAH")
      usd    <- asset("USD")
      mono   <- account("Asset", "Mono Black", List(uah, usd))
      cash   <- account("Asset", "Готівка")
      groc   <- account("Expense", "Продукти")
      sal    <- account("Income", "Зарплата")
      fees   <- account("Expense", "Комісії")
      system <- c.get("/api/accounts")
      sys = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield World(uah, usd, mono, cash, groc, sal, fees, sys("Conversion"), sys("Opening"))
  }

  private def subject(c: TestApp.Caller, name: String): Task[String] =
    c.post("/api/subjects", s"""{"name":"$name","tags":[]}""").map(id)

  private def withSubject(account: String, asset: String, amount: String, subject: Option[String]): String = {
    val sub = subject.fold("")(s => s""","subject":"$s"""")
    s"""{"account":"$account","asset":"$asset","amount":"$amount"$sub,"tags":[]}"""
  }

  private def subjectEntry(postings: List[String], version: Option[Int] = None, at: String = "2026-03-10T10:00:00Z"): String = {
    val v = version.fold("")(v => s""","version":$v""")
    s"""{"datetime":"$at",$Header$v,"postings":[${postings.mkString(",")}]}"""
  }

  // The subject (or null) of every posting of an entry, in order.
  private def subjects(j: Option[Json]): List[Option[String]] =
    objects(j.flatMap { case o: Json.Obj => o.get("postings"); case _ => None }).map(field(_, "subject"))

  // A posting of an existing entry, with the entry's own date and time unless `at` says otherwise.
  private def posting(entry: String, idx: Int, account: String, asset: String, amount: String, at: String = "datetime"): String =
    s"INSERT INTO postings (wallet_id, entry_id, idx, datetime, account_id, asset_id, amount) SELECT wallet_id, id, $idx, $at, $account, $asset, $amount FROM entries WHERE id = $entry"

  private def globalAsset(n: Long, ticker: String): Task[String] =
    TestSql
      .execute(
        s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES ($n, 'Global', NULL, 'Fiat', '$ticker', '$ticker', true)"
      )
      .as(n.toString)

  def spec =
    (suite("Entries")(
      test("invalid fields are reported together") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          bad       <- c.post(
            "/api/entries",
            s"""{"datetime":"2026-03-10T10:00:00Z","tags":[],"postings":[${posting(w.mono, w.uah, "0")}]}"""
          )
          kind    <- c.post("/api/entries", body(List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")), kind = Some("Gift")))
          amounts <- create(c, List((w.mono, w.uah, "1e3"), (w.groceries, w.uah, "0.0000000000000000001")))
          count   <- TestSql.count("entries")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad).sorted == List("postings", "postings[0].amount"),
          violated(kind) == List("kind"),
          violated(amounts) == List("postings[0].amount", "postings[1].amount"),
          count == 0
        )
      },
      test("unbalanced entry is refused with every unbalanced asset") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          r         <- create(
            c,
            List((w.mono, w.uah, "-810.74"), (w.groceries, w.uah, "800"), (w.mono, w.usd, "5"), (w.cash, w.usd, "-5"), (w.cash, w.usd, "1"))
          )
          count <- TestSql.count("entries")
          sums = objects(r.at("details", "imbalances")).map(o => (field(o, "asset").get, dec(field(o, "sum").get)))
        } yield assertTrue(
          r.status == Status.BadRequest,
          r.str("error").contains("EntryUnbalanced"),
          sums == List((w.uah, dec("-10.74")), (w.usd, dec("1"))),
          count == 0
        )
      },
      test("multi-asset entry balances per asset and keeps the order") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          r         <- create(
            c,
            List((w.mono, w.uah, "-41000"), (w.conversion, w.uah, "41000"), (w.conversion, w.usd, "-1000"), (w.mono, w.usd, "1000"))
          )
        } yield assertTrue(
          r.status == Status.Created,
          entryLines(r) == List(
            s"${w.mono} ${w.uah} -41000",
            s"${w.conversion} ${w.uah} 41000",
            s"${w.conversion} ${w.usd} -1000",
            s"${w.mono} ${w.usd} 1000"
          )
        )
      },
      test("member records a spending with the full form, author and order stored") {
        for {
          routes        <- fixture
          (c, cw, user) <- member(routes, "alice")
          w             <- world(c)
          r             <- create(c, List((w.mono, w.uah, "-810.74"), (w.groceries, w.uah, "810.74")), kind = Some("Spending"))
          stored        <- TestSql.strings(s"SELECT idx || ':' || account_id || ':' || datetime FROM postings WHERE wallet_id = $cw ORDER BY idx")
        } yield assertTrue(
          r.status == Status.Created,
          r.at("version").contains(Json.Num(1)),
          r.str("updatedBy").contains(user),
          r.str("kind").contains("Spending"),
          r.at("zone").isEmpty,
          r.at("description").forall(_ == Json.Null),
          !r.body.contains("walletId"),
          entryLines(r) == List(s"${w.mono} ${w.uah} -810.74", s"${w.groceries} ${w.uah} 810.74"),
          stored.size == 2,
          stored.head.startsWith(s"0:${w.mono}:2026-03-10 ")
        )
      },
      test("an account of another wallet or an unknown one is not found") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          (x, _, _) <- member(routes, "bob")
          w         <- world(c)
          theirs    <- world(x)
          alien     <- create(c, List((theirs.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          unknown   <- create(c, List((w.mono, w.uah, "-1"), ("12345", w.uah, "1")))
          count     <- TestSql.count("entries")
        } yield assertTrue(
          alien.status == Status.NotFound,
          alien.str("error").contains("EntryAccountNotFound"),
          alien.at("details", "account").contains(Json.Str(theirs.mono)),
          unknown.str("error").contains("EntryAccountNotFound"),
          count == 0
        )
      },
      test("disabled, unsupported and retired references are refused, system accounts take any enabled asset") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          eur       <- c.post("/api/assets", """{"type":"Fiat","ticker":"EUR","name":"EUR","identifiers":[]}""").map(id)
          gbp       <- c.post("/api/assets", """{"type":"Fiat","ticker":"GBP","name":"GBP","identifiers":[]}""").map(id)
          _         <- c.post(s"/api/wallet-assets/$gbp/disable")
          off       <- create(c, List((w.cash, gbp, "-1"), (w.groceries, gbp, "1")))
          notSup    <- create(c, List((w.mono, eur, "-1"), (w.groceries, eur, "1")))
          _         <- c.post(s"/api/accounts/${w.cash}/retire")
          retired   <- create(c, List((w.cash, w.uah, "-1"), (w.groceries, w.uah, "1")))
          system    <- create(c, List((w.opening, eur, "-1"), (w.conversion, eur, "1")))
        } yield assertTrue(
          off.status == Status.Conflict,
          off.str("error").contains("EntryAssetNotEnabled"),
          off.at("details", "asset").contains(Json.Str(gbp)),
          notSup.status == Status.Conflict,
          notSup.str("error").contains("EntryAssetNotSupported"),
          notSup.at("details", "account").contains(Json.Str(w.mono)),
          retired.status == Status.Conflict,
          retired.str("error").contains("EntryAccountRetired"),
          system.status == Status.Created
        )
      },
      test("simple forms map as the spec table") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          spend     <- simple(c, spending(w.mono, w.groceries, w.uah, "810.74"))
          income    <- simple(
            c,
            s"""{"kind":"Income","account":"${w.mono}","category":"${w.salary}","asset":"${w.uah}","amount":"5000"}"""
          )
          transfer <- simple(
            c,
            s"""{"kind":"Transfer","from":"${w.mono}","to":"${w.cash}","asset":"${w.uah}","amount":"100","fee":{"category":"${w.fees}","amount":"2"}}"""
          )
          plain    <- simple(c, s"""{"kind":"Transfer","from":"${w.mono}","to":"${w.cash}","asset":"${w.uah}","amount":"100"}""")
          exchange <- simple(
            c,
            s"""{"kind":"Exchange","from":{"account":"${w.mono}","asset":"${w.uah}","amount":"91800"},"to":{"account":"${w.mono}","asset":"${w.usd}","amount":"2000"},"fee":{"category":"${w.fees}","amount":"100"}}"""
          )
        } yield assertTrue(
          spend.status == Status.Created,
          spend.str("kind").contains("Spending"),
          entryLines(spend) == List(s"${w.mono} ${w.uah} -810.74", s"${w.groceries} ${w.uah} 810.74"),
          income.str("kind").contains("Income"),
          entryLines(income) == List(s"${w.salary} ${w.uah} -5000", s"${w.mono} ${w.uah} 5000"),
          transfer.str("kind").contains("Transfer"),
          entryLines(transfer) == List(s"${w.mono} ${w.uah} -102", s"${w.cash} ${w.uah} 100", s"${w.fees} ${w.uah} 2"),
          entryLines(plain) == List(s"${w.mono} ${w.uah} -100", s"${w.cash} ${w.uah} 100"),
          exchange.str("kind").contains("Exchange"),
          entryLines(exchange) == List(
            s"${w.mono} ${w.uah} -91900",
            s"${w.conversion} ${w.uah} 91800",
            s"${w.conversion} ${w.usd} -2000",
            s"${w.mono} ${w.usd} 2000",
            s"${w.fees} ${w.uah} 100"
          )
        )
      },
      test("simple forms refuse accounts of the wrong type, naming the field") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          cat       <- simple(c, spending(w.mono, w.salary, w.uah, "1"))
          acc       <- simple(c, spending(w.groceries, w.groceries, w.uah, "1"))
          sys       <- simple(c, spending(w.conversion, w.groceries, w.uah, "1"))
          fee       <- simple(
            c,
            s"""{"kind":"Transfer","from":"${w.mono}","to":"${w.cash}","asset":"${w.uah}","amount":"1","fee":{"category":"${w.salary}","amount":"1"}}"""
          )
          to <- simple(
            c,
            s"""{"kind":"Exchange","from":{"account":"${w.mono}","asset":"${w.uah}","amount":"1"},"to":{"account":"${w.groceries}","asset":"${w.usd}","amount":"1"}}"""
          )
          unknown <- simple(c, spending(w.mono, "12345", w.uah, "1"))
        } yield assertTrue(
          cat.status == Status.BadRequest,
          cat.str("error").contains("EntryFormAccountMismatch"),
          cat.str("details", "field").contains("category"),
          cat.at("details", "account").contains(Json.Str(w.salary)),
          acc.str("details", "field").contains("account"),
          sys.str("error").contains("EntryFormAccountMismatch"),
          fee.str("details", "field").contains("fee.category"),
          to.str("details", "field").contains("to.account"),
          unknown.status == Status.NotFound,
          unknown.str("error").contains("EntryAccountNotFound")
        )
      },
      test("the same from and to, the same exchange asset and bad amounts are invalid fields") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          same      <- simple(c, s"""{"kind":"Transfer","from":"${w.mono}","to":"${w.mono}","asset":"${w.uah}","amount":"1"}""")
          assets    <- simple(
            c,
            s"""{"kind":"Exchange","from":{"account":"${w.mono}","asset":"${w.uah}","amount":"1"},"to":{"account":"${w.cash}","asset":"${w.uah}","amount":"1"}}"""
          )
          neg <- simple(c, spending(w.mono, w.groceries, w.uah, "-5"))
          fee <- simple(
            c,
            s"""{"kind":"Transfer","from":"${w.mono}","to":"${w.cash}","asset":"${w.uah}","amount":"1","fee":{"category":"${w.fees}","amount":"0"}}"""
          )
          kind  <- simple(c, """{"kind":"Gift"}""")
          count <- TestSql.count("entries")
        } yield assertTrue(
          same.str("error").contains("ValidationFailed"),
          violated(same) == List("form.to"),
          violated(assets) == List("form.to.asset"),
          violated(neg) == List("form.amount"),
          violated(fee) == List("form.fee.amount"),
          kind.status == Status.BadRequest,
          count == 0
        )
      },
      test("update writes a new version and keeps the previous one in history") {
        for {
          routes       <- fixture
          (c, _, user) <- member(routes, "alice")
          w            <- world(c)
          made         <- create(c, List((w.mono, w.uah, "-810.74"), (w.groceries, w.uah, "810.74")))
          up           <- c.put(
            s"/api/entries/${id(made)}",
            body(List((w.mono, w.uah, "-900"), (w.groceries, w.uah, "900")), "2026-03-11T10:00:00Z", Some("Spending"), Some("Ринок"), Some(1))
          )
          history <- c.get(s"/api/entries/${id(made)}/versions")
          stored  <- TestSql.strings("SELECT datetime::text FROM postings ORDER BY idx")
          snap    <- TestSql.count("entry_versions")
          vs = objects(Some(history.json))
        } yield assertTrue(
          up.status == Status.Ok,
          up.at("version").contains(Json.Num(2)),
          up.str("description").contains("Ринок"),
          entryLines(up) == List(s"${w.mono} ${w.uah} -900", s"${w.groceries} ${w.uah} 900"),
          stored.forall(_.startsWith("2026-03-11")),
          snap == 1,
          vs.flatMap(o => o.get("version")) == List(Json.Num(2), Json.Num(1)),
          vs.forall(_.get("deleted").contains(Json.Bool(false))),
          lines(vs(1).get("entry")) == List(s"${w.mono} ${w.uah} -810.74", s"${w.groceries} ${w.uah} 810.74"),
          vs(1).get("entry").flatMap { case o: Json.Obj => o.get("description"); case _ => None }.forall(_ == Json.Null),
          vs.forall(_.get("entry").exists(e => e.toString.contains(user)))
        )
      },
      test("a stale version is refused and nothing changes") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          _         <- c.put(s"/api/entries/${id(made)}", body(List((w.mono, w.uah, "-2"), (w.groceries, w.uah, "2")), version = Some(1)))
          stale     <- c.put(s"/api/entries/${id(made)}", body(List((w.mono, w.uah, "-3"), (w.groceries, w.uah, "3")), version = Some(1)))
          staleS    <- c.put(s"/api/entries/${id(made)}/simple", simpleBody(spending(w.mono, w.groceries, w.uah, "3"), version = Some(5)))
          staleD    <- c.delete(s"/api/entries/${id(made)}?version=1")
          now       <- c.get(s"/api/entries/${id(made)}")
        } yield assertTrue(
          stale.status == Status.Conflict,
          stale.str("error").contains("EntryVersionConflict"),
          stale.at("details", "current").contains(Json.Num(2)),
          stale.str("details", "id").contains(id(made)),
          staleS.str("error").contains("EntryVersionConflict"),
          staleD.str("error").contains("EntryVersionConflict"),
          now.at("version").contains(Json.Num(2)),
          entryLines(now) == List(s"${w.mono} ${w.uah} -2", s"${w.groceries} ${w.uah} 2")
        )
      },
      test("two concurrent writes on one version: exactly one wins, history has no duplicate version") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          edit = (n: String) => c.put(s"/api/entries/${id(made)}", body(List((w.mono, w.uah, s"-$n"), (w.groceries, w.uah, n)), version = Some(1)))
          both   <- edit("2").zipPar(edit("3"))
          racing <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          raced  <- c.put(s"/api/entries/${id(racing)}", body(List((w.mono, w.uah, "-5"), (w.groceries, w.uah, "5")), version = Some(1)))
            .zipPar(c.delete(s"/api/entries/${id(racing)}?version=1"))
          versions <- TestSql.strings(s"SELECT version::text FROM entry_versions WHERE entry_id = ${id(made)} ORDER BY version")
          rows     <- TestSql.strings(
            s"SELECT entry_id || ':' || version || ':' || deleted FROM entry_versions WHERE entry_id = ${id(racing)} ORDER BY version"
          )
          current <- TestSql.strings(s"SELECT version::text FROM entries WHERE id = ${id(racing)}")
          (put, del) = raced
          codes      = List(both._1, both._2).map(_.status)
        } yield assertTrue(
          codes.sortBy(_.code) == List(Status.Ok, Status.Conflict),
          List(both._1, both._2).filter(_.status == Status.Conflict).forall(_.body.contains("EntryVersionConflict")),
          versions == List("1"),
          (put.status == Status.Ok && del.status == Status.Conflict && del.body.contains("EntryVersionConflict") &&
            rows.size == 1 && current == List("2")) ||
            (del.status == Status.NoContent && put.status == Status.NotFound && put.body.contains("EntryNotFound") &&
              rows.size == 2 && current.isEmpty)
        )
      },
      test("simple update replaces the postings through the same path") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- simple(c, spending(w.mono, w.groceries, w.uah, "10"))
          up        <- c.put(s"/api/entries/${id(made)}/simple", simpleBody(spending(w.cash, w.groceries, w.uah, "12"), version = Some(1)))
          bad       <- c.put(s"/api/entries/${id(made)}/simple", simpleBody(spending(w.cash, w.salary, w.uah, "12"), version = Some(2)))
        } yield assertTrue(
          up.status == Status.Ok,
          up.at("version").contains(Json.Num(2)),
          entryLines(up) == List(s"${w.cash} ${w.uah} -12", s"${w.groceries} ${w.uah} 12"),
          bad.str("error").contains("EntryFormAccountMismatch")
        )
      },
      test("a retired account, a disabled asset and a dropped supported asset stay editable in an old pair") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- create(c, List((w.mono, w.usd, "-5"), (w.cash, w.usd, "5")))
          _         <- c.post(s"/api/accounts/${w.cash}/retire")
          _         <- c.post(s"/api/wallet-assets/${w.usd}/disable")
          _         <- c.put(s"/api/accounts/${w.mono}", s"""{"name":"Mono Black","supportedAssets":${quoted(List(w.uah))},"tags":[]}""")
          kept      <- c.put(
            s"/api/entries/${id(made)}",
            body(List((w.mono, w.usd, "-6"), (w.cash, w.usd, "6")), description = Some("Змінено"), version = Some(1))
          )
          fresh <- create(c, List((w.mono, w.usd, "-1"), (w.cash, w.usd, "1")))
          added <- c.put(s"/api/entries/${id(made)}", body(List((w.mono, w.usd, "-6"), (w.groceries, w.usd, "6")), version = Some(2)))
        } yield assertTrue(
          kept.status == Status.Ok,
          kept.at("version").contains(Json.Num(2)),
          fresh.status == Status.Conflict,
          added.status == Status.Conflict
        )
      },
      test("a foreign entry is not found before the body is checked") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          (x, _, _) <- member(routes, "bob")
          w         <- world(c)
          theirs    <- world(x)
          made      <- create(x, List((theirs.mono, theirs.uah, "-1"), (theirs.groceries, theirs.uah, "1")))
          up        <- c.put(s"/api/entries/${id(made)}", body(List((w.mono, "99", "-1"), ("98", w.uah, "5")), version = Some(1)))
          upS       <- c.put(s"/api/entries/${id(made)}/simple", simpleBody(spending("1", "2", "3", "1"), version = Some(1)))
          del       <- c.delete(s"/api/entries/${id(made)}?version=1")
          get       <- c.get(s"/api/entries/${id(made)}")
          vs        <- c.get(s"/api/entries/${id(made)}/versions")
          unknown   <- c.get("/api/entries/1")
        } yield assertTrue(
          List(up, upS, del, get, vs, unknown).forall(r => r.status == Status.NotFound && r.str("error").contains("EntryNotFound"))
        )
      },
      test("delete leaves the ledger and keeps a history with a deletion marker") {
        for {
          routes       <- fixture
          (c, _, user) <- member(routes, "alice")
          w            <- world(c)
          made         <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          _            <- c.put(s"/api/entries/${id(made)}", body(List((w.mono, w.uah, "-2"), (w.groceries, w.uah, "2")), version = Some(1)))
          other        <- create(c, List((w.mono, w.uah, "-10"), (w.groceries, w.uah, "10")))
          stale        <- c.delete(s"/api/entries/${id(made)}?version=1")
          del          <- c.delete(s"/api/entries/${id(made)}?version=2")
          again        <- c.delete(s"/api/entries/${id(made)}?version=2")
          get          <- c.get(s"/api/entries/${id(made)}")
          history      <- c.get(s"/api/entries/${id(made)}/versions")
          balance      <- c.get(s"/api/balances?account=${w.mono}")
          reg          <- c.get(s"/api/accounts/${w.mono}/postings")
          list         <- c.get("/api/entries")
          marker       <- TestSql.strings(
            s"SELECT version || ':' || deleted || ':' || (snapshot IS NULL) || ':' || updated_by FROM entry_versions WHERE entry_id = ${id(made)} ORDER BY version"
          )
          left <- TestSql.count("postings")
          vs = objects(Some(history.json))
        } yield assertTrue(
          stale.str("error").contains("EntryVersionConflict"),
          del.status == Status.NoContent,
          again.status == Status.NotFound,
          get.status == Status.NotFound,
          history.status == Status.Ok,
          vs.flatMap(_.get("version")) == List(Json.Num(3), Json.Num(2), Json.Num(1)),
          vs.head.get("deleted").contains(Json.Bool(true)),
          vs.head.get("entry").forall(_ == Json.Null),
          vs.tail.forall(_.get("deleted").contains(Json.Bool(false))),
          marker == List(s"1:false:false:$user", s"2:false:false:$user", s"3:true:true:$user"),
          objects(Some(balance.json)).flatMap(field(_, "amount")).map(dec) == List(BigDecimal(-10)),
          amounts(reg) == List(BigDecimal(-10)),
          rows(reg).flatMap(field(_, "entry")) == List(id(other)),
          objects(list.at("items")).flatMap(field(_, "id")) == List(id(other)),
          left == 2
        )
      },
      test("entries are listed newest first across pages, both ways") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- ZIO.foreach((1 to 51).toList) { n =>
            create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")), at = f"2026-03-01T10:${n - 1}%02d:00Z")
          }
          first <- c.get("/api/entries")
          next = first.str("next").get
          second <- c.get(s"/api/entries?cursor=$next")
          prev = second.str("prev").get
          back  <- c.get(s"/api/entries?cursor=$prev")
          small <- c.get("/api/entries?limit=2")
          bad   <- c.get("/api/entries?limit=101")
          junk  <- c.get("/api/entries?cursor=zzz")
          ids = (r: TestResponse) => objects(r.at("items")).flatMap(field(_, "id"))
        } yield assertTrue(
          made.forall(_.status == Status.Created),
          ids(first).size == 50,
          ids(first).head == id(made.last),
          ids(first).last == id(made(1)),
          first.at("prev").forall(_ == Json.Null),
          ids(second) == List(id(made.head)),
          second.at("next").forall(_ == Json.Null),
          ids(back) == ids(first),
          back.at("prev").forall(_ == Json.Null),
          ids(small).size == 2,
          bad.status == Status.BadRequest,
          violated(bad) == List("limit"),
          violated(junk) == List("cursor")
        )
      },
      test("balances at an instant, zero sums left out, account filter, foreign account") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          (x, _, _) <- member(routes, "bob")
          w         <- world(c)
          theirs    <- world(x)
          _         <- create(c, List((w.salary, w.uah, "-5000"), (w.mono, w.uah, "5000")), at = "2026-03-01T10:00:00Z")
          _         <- create(c, List((w.mono, w.uah, "-810.74"), (w.groceries, w.uah, "810.74")), at = "2026-03-10T10:00:00Z")
          _         <- create(c, List((w.mono, w.usd, "-5"), (w.cash, w.usd, "5")), at = "2026-03-11T10:00:00Z")
          _         <- create(c, List((w.cash, w.usd, "-5"), (w.groceries, w.usd, "5")), at = "2026-03-12T10:00:00Z")
          early     <- c.get(s"/api/balances?at=2026-03-05T00:00:00Z&account=${w.mono}")
          late      <- c.get(s"/api/balances?at=2026-03-31T00:00:00Z&account=${w.mono}")
          all       <- c.get("/api/balances?at=2026-03-31T00:00:00Z")
          today     <- c.get("/api/balances")
          foreign   <- c.get(s"/api/balances?account=${theirs.mono}")
          badAt     <- c.get("/api/balances?at=yesterday&account=x")
          sums = (r: TestResponse) => objects(Some(r.json)).map(o => (field(o, "account").get, field(o, "asset").get, dec(field(o, "amount").get)))
        } yield assertTrue(
          sums(early) == List((w.mono, w.uah, dec("5000"))),
          sums(late) == List((w.mono, w.uah, dec("4189.26")), (w.mono, w.usd, dec("-5"))),
          sums(all).contains((w.cash, w.usd, dec("0"))) == false,
          sums(all).map(s => (s._1, s._2)).toSet.size == sums(all).size,
          sums(all).exists(_._1 == w.groceries),
          !sums(all).exists(_._1 == w.cash),
          sums(today) == sums(all),
          foreign.status == Status.NotFound,
          foreign.str("error").contains("AccountNotFound"),
          badAt.status == Status.BadRequest,
          violated(badAt) == List("at", "account")
        )
      },
      test("a posting carries its own subject through the full API, history and register") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          flat      <- subject(c, "Депозит Mono березень")
          made      <- c.post(
            "/api/entries",
            subjectEntry(List(withSubject(w.salary, w.uah, "-157.41", Some(flat)), withSubject(w.mono, w.uah, "157.41", None)))
          )
          read <- c.get(s"/api/entries/${id(made)}")
          up   <- c.put(
            s"/api/entries/${id(made)}",
            subjectEntry(List(withSubject(w.salary, w.uah, "-100", None), withSubject(w.mono, w.uah, "100", Some(flat))), Some(1))
          )
          versions <- c.get(s"/api/entries/${id(made)}/versions")
          reg      <- c.get(s"/api/accounts/${w.salary}/postings")
          regMono  <- c.get(s"/api/accounts/${w.mono}/postings")
          stored   <- TestSql.strings(s"SELECT coalesce(subject_id::text, '-') FROM postings WHERE entry_id = ${id(made)} ORDER BY idx")
          snap     <- TestSql.strings(s"SELECT snapshot->'postings'->0->>'subject' FROM entry_versions WHERE entry_id = ${id(made)} AND version = 1")
        } yield assertTrue(
          made.status == Status.Created,
          subjects(Some(made.json)) == List(Some(flat), None),
          subjects(Some(read.json)) == List(Some(flat), None),
          up.status == Status.Ok,
          subjects(Some(up.json)) == List(None, Some(flat)),
          stored == List("-", flat),
          snap == List(flat),
          objects(Some(versions.json)).flatMap(v => v.get("entry").collect { case o: Json.Obj => subjects(Some(o)) }) ==
            List(List(None, Some(flat)), List(Some(flat), None)),
          rows(reg).map(field(_, "subject")) == List(None),
          rows(regMono).map(field(_, "subject")) == List(Some(flat))
        )
      },
      test("a subject of another wallet or an unknown one is not found") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          (x, _, _) <- member(routes, "bob")
          w         <- world(c)
          theirs    <- subject(x, "Чуже")
          alien     <-
            c.post("/api/entries", subjectEntry(List(withSubject(w.mono, w.uah, "-1", Some(theirs)), withSubject(w.groceries, w.uah, "1", None))))
          unknown <-
            c.post("/api/entries", subjectEntry(List(withSubject(w.mono, w.uah, "-1", None), withSubject(w.groceries, w.uah, "1", Some("12345")))))
          simpleAl <- simple(
            c,
            s"""{"kind":"Spending","account":"${w.mono}","category":"${w.groceries}","asset":"${w.uah}","amount":"1","subject":"$theirs"}"""
          )
          count <- TestSql.count("entries")
        } yield assertTrue(
          alien.status == Status.NotFound,
          alien.str("error").contains("EntrySubjectNotFound"),
          alien.at("details", "subject").contains(Json.Str(theirs)),
          unknown.str("error").contains("EntrySubjectNotFound"),
          simpleAl.str("error").contains("EntrySubjectNotFound"),
          count == 0
        )
      },
      test("a retired subject is refused on a new entry and kept on an old one") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          auto      <- subject(c, "Авто")
          flat      <- subject(c, "Квартира")
          made <- c.post("/api/entries", subjectEntry(List(withSubject(w.mono, w.uah, "-1", None), withSubject(w.groceries, w.uah, "1", Some(auto)))))
          _    <- c.post(s"/api/subjects/$auto/retire")
          _    <- c.post(s"/api/subjects/$flat/retire")
          fresh <-
            c.post("/api/entries", subjectEntry(List(withSubject(w.mono, w.uah, "-1", None), withSubject(w.groceries, w.uah, "1", Some(auto)))))
          freshForm <-
            simple(c, s"""{"kind":"Spending","account":"${w.mono}","category":"${w.groceries}","asset":"${w.uah}","amount":"1","subject":"$auto"}""")
          kept <- c.put(
            s"/api/entries/${id(made)}",
            subjectEntry(List(withSubject(w.mono, w.uah, "-5", None), withSubject(w.groceries, w.uah, "5", Some(auto))), Some(1))
          )
          keptForm <- c.put(
            s"/api/entries/${id(made)}/simple",
            simpleBody(
              s"""{"kind":"Spending","account":"${w.mono}","category":"${w.groceries}","asset":"${w.uah}","amount":"6","subject":"$auto"}""",
              version = Some(2)
            )
          )
          added <- c.put(
            s"/api/entries/${id(made)}",
            subjectEntry(List(withSubject(w.mono, w.uah, "-5", Some(flat)), withSubject(w.groceries, w.uah, "5", Some(auto))), Some(3))
          )
          count <- TestSql.count("entries")
        } yield assertTrue(
          fresh.status == Status.Conflict,
          fresh.str("error").contains("EntrySubjectRetired"),
          fresh.at("details", "subject").contains(Json.Str(auto)),
          freshForm.str("error").contains("EntrySubjectRetired"),
          kept.status == Status.Ok,
          subjects(Some(kept.json)) == List(None, Some(auto)),
          keptForm.status == Status.Ok,
          added.status == Status.Conflict,
          added.at("details", "subject").contains(Json.Str(flat)),
          count == 1
        )
      },
      test("simple forms put the subject on the postings the spec marks") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          s         <- subject(c, "ОВДП 238992")
          spend     <-
            simple(c, s"""{"kind":"Spending","account":"${w.mono}","category":"${w.groceries}","asset":"${w.uah}","amount":"1200","subject":"$s"}""")
          income <-
            simple(c, s"""{"kind":"Income","account":"${w.mono}","category":"${w.salary}","asset":"${w.uah}","amount":"5000","subject":"$s"}""")
          transfer <- simple(
            c,
            s"""{"kind":"Transfer","from":"${w.mono}","to":"${w.cash}","asset":"${w.uah}","amount":"100","fee":{"category":"${w.fees}","amount":"2"},"subject":"$s"}"""
          )
          plain    <- simple(c, s"""{"kind":"Transfer","from":"${w.mono}","to":"${w.cash}","asset":"${w.uah}","amount":"100","subject":"$s"}""")
          exchange <- simple(
            c,
            s"""{"kind":"Exchange","from":{"account":"${w.mono}","asset":"${w.uah}","amount":"91800"},"to":{"account":"${w.mono}","asset":"${w.usd}","amount":"2000"},"fee":{"category":"${w.fees}","amount":"100"},"subject":"$s"}"""
          )
          none <- simple(c, spending(w.mono, w.groceries, w.uah, "1"))
          edit <- c.put(
            s"/api/entries/${id(none)}/simple",
            simpleBody(
              s"""{"kind":"Spending","account":"${w.mono}","category":"${w.groceries}","asset":"${w.uah}","amount":"1","subject":"$s"}""",
              version = Some(1)
            )
          )
        } yield assertTrue(
          subjects(Some(spend.json)) == List(None, Some(s)),
          subjects(Some(income.json)) == List(Some(s), None),
          subjects(Some(transfer.json)) == List(Some(s), Some(s), Some(s)),
          subjects(Some(plain.json)) == List(Some(s), Some(s)),
          entryLines(exchange).size == 5,
          subjects(Some(exchange.json)) == List(Some(s), None, None, Some(s), Some(s)),
          subjects(Some(none.json)) == List(None, None),
          subjects(Some(edit.json)) == List(None, Some(s))
        )
      },
      test("the register lists postings newest first with the running balance") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          (x, _, _) <- member(routes, "bob")
          w         <- world(c)
          theirs    <- world(x)
          _         <- create(c, List((w.salary, w.uah, "-5000"), (w.mono, w.uah, "5000")), at = "2026-03-01T10:00:00Z", kind = Some("Income"))
          _         <- create(c, List((w.mono, w.uah, "-810.74"), (w.groceries, w.uah, "810.74")), at = "2026-03-10T10:00:00Z")
          _         <- create(c, List((w.mono, w.usd, "-5"), (w.cash, w.usd, "5")), at = "2026-03-11T10:00:00Z")
          _         <- create(c, List((w.mono, w.uah, "-100"), (w.groceries, w.uah, "100")), at = "2026-03-12T10:00:00Z")
          reg       <- c.get(s"/api/accounts/${w.mono}/postings")
          onlyUah   <- c.get(s"/api/accounts/${w.mono}/postings?asset=${w.uah}")
          usd       <- c.get(s"/api/accounts/${w.mono}/postings?asset=${w.usd}")
          foreign   <- c.get(s"/api/accounts/${theirs.mono}/postings")
          unknown   <- c.get("/api/accounts/1/postings")
          badAsset  <- c.get(s"/api/accounts/${w.mono}/postings?asset=uah")
          first = rows(reg).head
        } yield assertTrue(
          amounts(reg) == List(dec("4089.26"), dec("-5"), dec("4189.26"), dec("5000")),
          amounts(onlyUah) == List(dec("4089.26"), dec("4189.26"), dec("5000")),
          amounts(usd, "amount") == List(dec("-5")),
          !first.contains("zone"),
          first.get("version").contains(Json.Num(1)),
          first.get("otherAccounts").contains(Json.Arr(Json.Str(w.groceries))),
          first.get("idx").contains(Json.Num(0)),
          rows(reg).last.get("kind").contains(Json.Str("Income")),
          foreign.status == Status.NotFound,
          foreign.str("error").contains("AccountNotFound"),
          unknown.str("error").contains("AccountNotFound"),
          violated(badAsset) == List("asset")
        )
      },
      test("the same account twice in one entry is paged exactly once per posting") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          _         <- create(c, List((w.salary, w.uah, "-1000"), (w.mono, w.uah, "1000")), at = "2026-03-01T10:00:00Z")
          ex        <- create(
            c,
            List((w.mono, w.uah, "-400"), (w.conversion, w.uah, "400"), (w.conversion, w.usd, "-10"), (w.mono, w.usd, "10")),
            at = "2026-03-02T10:00:00Z"
          )
          one   <- c.get(s"/api/accounts/${w.mono}/postings?limit=1")
          two   <- c.get(s"/api/accounts/${w.mono}/postings?limit=1&cursor=${one.str("next").get}")
          three <- c.get(s"/api/accounts/${w.mono}/postings?limit=1&cursor=${two.str("next").get}")
          back  <- c.get(s"/api/accounts/${w.mono}/postings?limit=1&cursor=${three.str("prev").get}")
          pick = (r: TestResponse) =>
            rows(r).map(o => (field(o, "entry").get, o.get("idx").collect { case Json.Num(n) => n.intValue }.get, dec(field(o, "balance").get)))
        } yield assertTrue(
          pick(one) == List((id(ex), 3, dec("10"))),
          pick(two) == List((id(ex), 0, dec("600"))),
          rows(three).size == 1,
          three.at("next").forall(_ == Json.Null),
          pick(back) == pick(two),
          rows(one).head.get("otherAccounts").contains(Json.Arr(Json.Str(w.conversion)))
        )
      },
      test("other wallets' entries, postings and versions are invisible to SQL, cross-wallet writes are refused") {
        for {
          routes     <- fixture
          (c, cw, _) <- member(routes, "alice")
          (x, xw, _) <- member(routes, "bob")
          w          <- world(c)
          theirs     <- world(x)
          mine       <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          _          <- c.put(s"/api/entries/${id(mine)}", body(List((w.mono, w.uah, "-2"), (w.groceries, w.uah, "2")), version = Some(1)))
          other      <- create(x, List((theirs.mono, theirs.uah, "-1"), (theirs.groceries, theirs.uah, "1")))
          _          <- x.delete(s"/api/entries/${id(other)}?version=1")
          _          <- create(x, List((theirs.mono, theirs.uah, "-7"), (theirs.groceries, theirs.uah, "7")))
          app = Map("app.wallet_id" -> cw)
          entries  <- TestSql.asApp(app)("SELECT id::text FROM entries")
          postings <- TestSql.asApp(app)("SELECT entry_id::text FROM postings")
          versions <- TestSql.asApp(app)("SELECT wallet_id::text FROM entry_versions")
          nobody   <- TestSql.asApp(Map.empty)("SELECT id::text FROM entries")
          insert   <- TestSql.asApp(app)(
            s"INSERT INTO entries (wallet_id, id, version, datetime, updated_by, updated_at) VALUES ($xw, 5, 1, now(), 1, now()) RETURNING id::text"
          ).either
          insertVersion <- TestSql.asApp(app)(
            s"INSERT INTO entry_versions (wallet_id, entry_id, version, deleted, updated_by, updated_at) VALUES ($xw, 5, 1, true, 1, now()) RETURNING version::text"
          ).either
          update <- TestSql.asApp(app)("WITH u AS (UPDATE entries SET description = 'x' WHERE wallet_id = " + xw +
            " RETURNING id) SELECT count(*)::text FROM u")
          alien   <- TestSql.refusal(app)(posting(id(mine), 9, theirs.mono, w.uah, "1"))
          ownFine <- TestSql.refusal(app)(posting(id(mine), 9, w.mono, w.uah, "1"))
          zero    <- TestSql.refusal(app)(posting(id(mine), 10, w.mono, w.uah, "0"))
        } yield assertTrue(
          entries == List(id(mine)),
          postings == List(id(mine), id(mine)),
          versions == List(cw),
          nobody.isEmpty,
          insert.isLeft,
          insertVersion.isLeft,
          update == List("0"),
          alien.contains(TestSql.foreignKey("postings_wallet_id_account_id_fkey")),
          ownFine.isEmpty,
          zero.map(_.state).contains("23514")
        )
      },
      test("the database refuses a posting with another date than its entry's") {
        for {
          routes     <- fixture
          (c, cw, _) <- member(routes, "alice")
          w          <- world(c)
          made       <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          app = Map("app.wallet_id" -> cw)
          later   <- TestSql.refusal(app)(posting(id(made), 9, w.mono, w.uah, "1", at = "datetime + interval '1 second'"))
          earlier <- TestSql.refusal(app)(posting(id(made), 9, w.mono, w.uah, "1", at = "datetime - interval '1 microsecond'"))
          same    <- TestSql.refusal(app)(posting(id(made), 9, w.mono, w.uah, "1"))
        } yield assertTrue(
          later.contains(TestSql.foreignKey("postings_wallet_id_entry_id_datetime_fkey")),
          earlier.contains(TestSql.foreignKey("postings_wallet_id_entry_id_datetime_fkey")),
          same.isEmpty
        )
      },
      test("the database moves the postings with their entry") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          _         <- TestSql.execute(s"UPDATE entries SET datetime = '2026-04-01T08:30:00Z' WHERE id = ${id(made)}")
          moved     <- TestSql.strings(s"SELECT datetime::text FROM postings WHERE entry_id = ${id(made)} ORDER BY idx")
          entryAt   <- TestSql.strings(s"SELECT datetime::text FROM entries WHERE id = ${id(made)}")
        } yield assertTrue(moved.size == 2, moved.toSet == entryAt.toSet)
      },
      test("an entry moved to another day counts on its new day in balances, the register and the category totals") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- create(c, List((w.mono, w.uah, "-30"), (w.groceries, w.uah, "30")), at = "2026-11-30T10:00:00Z")
          before    <- c.get("/api/analytics/categories?from=2026-12-01&to=2026-12-31")
          upd       <- c.put(
            s"/api/entries/${id(made)}",
            body(List((w.mono, w.uah, "-30"), (w.groceries, w.uah, "30")), at = "2026-12-01T10:00:00Z", version = Some(1))
          )
          november <- c.get("/api/analytics/categories?from=2026-11-01&to=2026-11-30")
          december <- c.get("/api/analytics/categories?from=2026-12-01&to=2026-12-31")
          onNov30  <- c.get(s"/api/balances?at=2026-11-30T23:00:00Z&account=${w.mono}")
          onDec01  <- c.get(s"/api/balances?at=2026-12-01T23:00:00Z&account=${w.mono}")
          reg      <- c.get(s"/api/accounts/${w.mono}/postings")
          stored   <- TestSql.strings(s"SELECT DISTINCT datetime::text FROM postings WHERE entry_id = ${id(made)}")
          sums = (r: TestResponse) => objects(r.at("rows")).flatMap(field(_, "amount")).map(dec)
        } yield assertTrue(
          sums(before).isEmpty,
          upd.status == Status.Ok,
          sums(november).isEmpty,
          sums(december) == List(dec("30")),
          objects(Some(onNov30.json)).isEmpty,
          objects(Some(onDec01.json)).flatMap(field(_, "amount")).map(dec) == List(dec("-30")),
          rows(reg).flatMap(field(_, "datetime")) == List("2026-12-01T10:00:00Z"),
          stored == List("2026-12-01 10:00:00+00")
        )
      },
      test("the database refuses a posting in an asset the wallet has not enabled, whoever else enabled it") {
        for {
          routes     <- fixture
          (c, cw, _) <- member(routes, "alice")
          (x, _, _)  <- member(routes, "bob")
          w          <- world(c)
          theirs     <- world(x)
          other      <- globalAsset(9001, "EUR")
          _          <- x.post("/api/wallet-assets", s"""{"asset":"$other"}""")
          made       <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          app = Map("app.wallet_id" -> cw)
          enabledElsewhere <- TestSql.refusal(app)(posting(id(made), 9, w.mono, other, "1"))
          custom           <- TestSql.refusal(app)(posting(id(made), 9, w.mono, theirs.uah, "1"))
          unknown          <- TestSql.refusal(app)(posting(id(made), 9, w.mono, "12345", "1"))
          enabled          <- TestSql.refusal(app)(posting(id(made), 9, w.mono, w.usd, "1"))
        } yield assertTrue(
          enabledElsewhere.contains(TestSql.foreignKey("postings_wallet_id_asset_id_fkey")),
          custom.contains(TestSql.foreignKey("postings_wallet_id_asset_id_fkey")),
          unknown.contains(TestSql.foreignKey("postings_wallet_id_asset_id_fkey")),
          enabled.isEmpty
        )
      },
      test("disabling an asset keeps the postings in it, and the entry stays readable and editable") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- create(c, List((w.mono, w.usd, "-5"), (w.cash, w.usd, "5")))
          off       <- c.post(s"/api/wallet-assets/${w.usd}/disable")
          read      <- c.get(s"/api/entries/${id(made)}")
          kept      <- TestSql.count(s"postings WHERE asset_id = ${w.usd}")
          again     <- c.put(s"/api/entries/${id(made)}", body(List((w.mono, w.usd, "-6"), (w.cash, w.usd, "6")), version = Some(1)))
        } yield assertTrue(
          off.status == Status.Ok,
          off.at("isActive").contains(Json.Bool(false)),
          read.status == Status.Ok,
          entryLines(read) == List(s"${w.mono} ${w.usd} -5", s"${w.cash} ${w.usd} 5"),
          kept == 2,
          again.status == Status.Ok,
          entryLines(again) == List(s"${w.mono} ${w.usd} -6", s"${w.cash} ${w.usd} 6")
        )
      },
      test("every endpoint needs a wallet token, a version is required to delete") {
        for {
          routes    <- fixture
          (c, _, _) <- member(routes, "alice")
          w         <- world(c)
          made      <- create(c, List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")))
          noVer     <- c.delete(s"/api/entries/${id(made)}")
          badVer    <- c.delete(s"/api/entries/${id(made)}?version=x")
          zeroVer   <- c.put(s"/api/entries/${id(made)}", body(List((w.mono, w.uah, "-2"), (w.groceries, w.uah, "2")), version = Some(0)))
          junkId    <- c.get("/api/entries/abc")
          _         <- c.forget
          get       <- c.get("/api/entries")
          post      <- c.post("/api/entries/simple", "{}")
          bal       <- c.get("/api/balances")
          reg       <- c.get(s"/api/accounts/${w.mono}/postings")
        } yield assertTrue(
          noVer.status == Status.BadRequest,
          noVer.str("error").contains("InvalidRequest"),
          badVer.status == Status.BadRequest,
          zeroVer.status == Status.BadRequest,
          violated(zeroVer) == List("version"),
          junkId.status != Status.Ok,
          List(get, post, bal, reg).forall(_.status == Status.Unauthorized)
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
