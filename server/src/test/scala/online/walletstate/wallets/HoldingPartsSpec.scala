package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.net.URLEncoder
import java.time.Instant

/** The parts of a payment per holding account: payout rules, record, link, skip and reopen. */
object HoldingPartsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field")).sorted

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private def on(date: String): UIO[Unit] = TestClock.setTime(Instant.parse(s"${date}T10:00:00Z"))

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def asset(c: TestApp.Caller, tpe: String, ticker: String) =
    c.post("/api/assets", s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def account(c: TestApp.Caller, tpe: String, name: String, assets: List[String] = Nil) =
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""")

  private def entry(c: TestApp.Caller, at: String, postings: List[(String, String, String)], description: Option[String] = None) = {
    val ps = postings.map((a, s, amount) => s"""{"account":"$a","asset":"$s","amount":"$amount","tags":[]}""").mkString(",")
    c.post("/api/entries", s"""{"datetime":"$at","tags":[]${description.fold("")(d => s""","description":"$d"""")},"postings":[$ps]}""")
  }

  /**
   * The bond «ОВДП 238968» with its terms and the subject linked to it. Held on «Mono ОВДП» (`ovdp`, supports only the bond) with a rule paying to
   * «Mono Black» (`black`), on «Inzhur» (`inzhur`, UAH and the bond: paid to itself) and on «ICU Broker» (`broker`, only the bond, no rule).
   */
  private final case class World(
      uah: String,
      bond: String,
      ovdp: String,
      inzhur: String,
      broker: String,
      black: String,
      white: String,
      capital: String,
      income: String,
      pdfo: String,
      levy: String,
      unsorted: String,
      subject: String
  )

  private def terms(w: World): String =
    s"""{"faceValue":"1000","faceAsset":"${w.uah}","issuedOn":"2024-01-10","maturesOn":"2026-12-09","coupons":[{"date":"2026-06-10","amount":"82.85"},{"date":"2026-12-09","amount":"82.85"}]}"""

  private def world(c: TestApp.Caller): Task[World] =
    for {
      uah     <- asset(c, "Fiat", "UAH").map(id)
      bond    <- asset(c, "Bond", "UA4000238968").map(id)
      ovdp    <- account(c, "Asset", "Mono ОВДП", List(bond)).map(id)
      inzhur  <- account(c, "Asset", "Inzhur", List(uah, bond)).map(id)
      broker  <- account(c, "Asset", "ICU Broker", List(bond)).map(id)
      black   <- account(c, "Asset", "Mono Black", List(uah)).map(id)
      white   <- account(c, "Asset", "Mono White", List(uah)).map(id)
      capital <- account(c, "Equity", "Капітал").map(id)
      income  <- account(c, "Income", "Купони").map(id)
      pdfo    <- account(c, "Expense", "ПДФО").map(id)
      levy    <- account(c, "Expense", "Військовий збір").map(id)
      sys     <- c.get("/api/accounts").map(r => objects(Some(r.json)).find(a => field(a, "role").contains("Unsorted")).flatMap(field(_, "id")).get)
      sub     <- c.post("/api/subjects", s"""{"name":"ОВДП 238968","link":{"type":"Asset","asset":"$bond"},"tags":[]}""").map(id)
      w = World(uah, bond, ovdp, inzhur, broker, black, white, capital, income, pdfo, levy, sys, sub)
      _ <- c.put(s"/api/assets/$bond/bond", terms(w))
    } yield w

  private def buy(c: TestApp.Caller, w: World, account: String, units: String, at: String = "2026-05-05") =
    entry(c, s"${at}T10:00:00Z", List((account, w.bond, units), (w.capital, w.bond, s"-$units")))

  // 20 on «Mono ОВДП», 10 on «Inzhur» and 5 on «ICU Broker».
  private def held(c: TestApp.Caller, w: World) =
    buy(c, w, w.ovdp, "20") *> buy(c, w, w.inzhur, "10") *> buy(c, w, w.broker, "5")

  private def taxesJson(w: World): String =
    s"""[{"name":"ПДФО","rate":"18","account":"${w.pdfo}"},{"name":"Військовий збір","rate":"5","account":"${w.levy}"}]"""

  private def settings(w: World, taxes: String = "[]", rules: List[(String, String)] = Nil) = {
    val payouts = rules.map((a, p) => s"""{"account":"$a","payoutAccount":"$p"}""").mkString("[", ",", "]")
    s"""{"payouts":$payouts,"incomeAccount":"${w.income}","taxes":$taxes}"""
  }

  private def setUp(c: TestApp.Caller, w: World, taxes: String = "[]") =
    c.put(s"/api/subjects/${w.subject}/holding", settings(w, taxes, List((w.ovdp, w.black))))

  private def schedule(c: TestApp.Caller, w: World) = c.get(s"/api/subjects/${w.subject}/holding/schedule")

  private def payments(r: TestResponse): List[Json.Obj] = objects(r.at("payments"))

  private def parts(p: Json.Obj): List[Json.Obj] = objects(p.get("parts"))

  private def coupon(r: TestResponse): Json.Obj = payments(r).find(p => field(p, "type").contains("Coupon")).get

  private def partOf(r: TestResponse, account: String): Json.Obj = parts(coupon(r)).find(field(_, "account").contains(account)).get

  private def amountsOf(p: Json.Obj): List[String] =
    (p.get("gross").toList ++ p.get("taxes").toList.flatMap { case Json.Arr(xs) => xs.toList; case _ => Nil } ++ p.get("net").toList).collect {
      case Json.Str(s) => s
    }

  private def postingsOf(r: TestResponse): List[(String, String, String, Option[String])] =
    objects(r.at("postings")).map(p => (field(p, "account").get, field(p, "asset").get, field(p, "amount").get, field(p, "subject")))

  private def post(c: TestApp.Caller, w: World, path: String, body: String) = c.post(s"/api/subjects/${w.subject}/holding/payments$path", body)

  private def record(c: TestApp.Caller, w: World, account: String, extra: String = "", date: String = "2026-06-10", tpe: String = "Coupon") =
    post(c, w, "", s"""{"date":"$date","type":"$tpe","account":"$account"$extra}""")

  private def link(
      c: TestApp.Caller,
      w: World,
      account: String,
      entryId: String,
      version: Int = 1,
      extra: String = "",
      date: String = "2026-06-10",
      tpe: String = "Coupon"
  ) = post(c, w, "/link", s"""{"date":"$date","type":"$tpe","account":"$account","entry":"$entryId","version":$version$extra}""")

  private def skip(c: TestApp.Caller, w: World, account: String, date: String = "2026-06-10", tpe: String = "Coupon") =
    post(c, w, "/skip", s"""{"date":"$date","type":"$tpe","account":"$account"}""")

  private def reopen(c: TestApp.Caller, w: World, account: String, date: String = "2026-06-10", tpe: String = "Coupon") =
    post(c, w, "/reopen", s"""{"date":"$date","type":"$tpe","account":"$account"}""")

  private def candidates(
      c: TestApp.Caller,
      w: World,
      account: String,
      q: Option[String] = None,
      date: String = "2026-06-10",
      tpe: String = "Coupon"
  ) =
    c.get(
      s"/api/subjects/${w.subject}/holding/payments/candidates?date=$date&type=$tpe&account=$account${q.fold("")(t =>
          s"&q=${URLEncoder.encode(t, "UTF-8")}"
        )}"
    )

  // An imported inflow: money to `to` against «Нерозібрані».
  private def imported(c: TestApp.Caller, w: World, to: String, amount: String, at: String, description: Option[String] = None, version: Int = 1) =
    entry(c, s"${at}T09:00:00Z", List((to, w.uah, amount), (w.unsorted, w.uah, s"-$amount")), description).map(r => (id(r), version))

  private def balanceOf(c: TestApp.Caller, account: String, asset: String): Task[String] =
    c.get(s"/api/balances?account=$account").map(r =>
      objects(Some(r.json)).find(field(_, "asset").contains(asset)).flatMap(field(_, "amount")).getOrElse("0")
    )

  private def version(r: TestResponse): Option[Int] = r.at("version").collect { case Json.Num(n) => n.intValue }

  private def fixture = TestApp.routes()

  def spec =
    (suite("Holding payment parts")(
      test("a payment has a part per account, each with its payout from the rule, the default or nothing") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- held(c, w)
          _      <- setUp(c, w)
          r      <- schedule(c, w)
        } yield assertTrue(
          parts(coupon(r)).map(p => (field(p, "account").get, field(p, "units").get, field(p, "payoutAccount"), field(p, "status").get)) == List(
            (w.ovdp, "20", Some(w.black), "Due"),
            (w.inzhur, "10", Some(w.inzhur), "Due"),
            (w.broker, "5", None, "Due")
          ),
          parts(coupon(r)).map(amountsOf) == List(List("1657.00", "1657.00"), List("828.50", "828.50"), List("414.25", "414.25")).map(l =>
            List(l.head) ++ List(l.last)
          ),
          field(coupon(r), "units").contains("35"),
          field(coupon(r), "status").contains("Due"),
          amountsOf(coupon(r)) == List("2899.75", "2899.75")
        )
      },
      test("parts are recorded to their own payout accounts, a part without one is refused, a closed part stays closed") {
        for {
          _       <- on("2026-06-12")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          _       <- held(c, w)
          _       <- setUp(c, w)
          first   <- record(c, w, w.ovdp)
          part    <- schedule(c, w)
          second  <- record(c, w, w.inzhur)
          nowhere <- record(c, w, w.broker)
          again   <- record(c, w, w.ovdp)
          e1      <- c.get(s"/api/entries/${first.str("entry").getOrElse("0")}")
          e2      <- c.get(s"/api/entries/${second.str("entry").getOrElse("0")}")
          black   <- balanceOf(c, w.black, w.uah)
          inzhur  <- balanceOf(c, w.inzhur, w.uah)
          after   <- schedule(c, w)
          count   <- TestSql.count("holding_payments")
        } yield assertTrue(
          first.status == Status.Created,
          first.str("status").contains("Recorded"),
          first.str("payoutAccount").contains(w.black),
          first.str("net").contains("1657.00"),
          postingsOf(e1) == List((w.black, w.uah, "1657.00", None), (w.income, w.uah, "-1657.00", Some(w.subject))),
          postingsOf(e2) == List((w.inzhur, w.uah, "828.50", None), (w.income, w.uah, "-828.50", Some(w.subject))),
          black == "1657.00",
          inzhur == "828.50",
          field(coupon(part), "status").contains("Due"),
          parts(coupon(part)).map(field(_, "status").get) == List("Recorded", "Due", "Due"),
          nowhere.status == Status.Conflict,
          nowhere.str("error").contains("HoldingPayoutMissing"),
          again.status == Status.Conflict,
          again.str("error").contains("HoldingPartClosed"),
          count == 2,
          amountsOf(coupon(after)) == List("2899.75", "2899.75"),
          field(coupon(after), "units").contains("35"),
          field(coupon(after), "status").contains("Due")
        )
      },
      test("deleting the entry of a recorded part makes it due again") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- held(c, w)
          _      <- setUp(c, w)
          r      <- record(c, w, w.ovdp)
          del    <- c.delete(s"/api/entries/${r.str("entry").getOrElse("0")}?version=1")
          after  <- schedule(c, w)
          count  <- TestSql.count("holding_payments")
        } yield assertTrue(
          del.status == Status.NoContent,
          field(partOf(after, w.ovdp), "status").contains("Due"),
          amountsOf(partOf(after, w.ovdp)) == List("1657.00", "1657.00"),
          count == 0
        )
      },
      test("an account that held nothing, a payment that is not due or not announced are refused per part") {
        for {
          _       <- on("2026-06-12")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          _       <- held(c, w)
          _       <- setUp(c, w)
          nothing <- record(c, w, w.black)
          future  <- record(c, w, w.ovdp, date = "2026-12-09")
          missing <- record(c, w, w.ovdp, date = "2026-06-11")
          skipped <- skip(c, w, w.black)
          entries <- c.get("/api/entries")
        } yield assertTrue(
          nothing.status == Status.Conflict,
          nothing.str("error").contains("HoldingNotHeld"),
          nothing.at("details", "account").contains(Json.Str(w.black)),
          skipped.str("error").contains("HoldingNotHeld"),
          future.str("error").contains("HoldingPaymentNotDue"),
          missing.status == Status.NotFound,
          missing.str("error").contains("HoldingPaymentNotFound"),
          objects(entries.at("items")).size == 3
        )
      },
      test("the same part is closed once under concurrent requests") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- held(c, w)
          _      <- setUp(c, w)
          both   <- ZIO.collectAllPar(List(record(c, w, w.ovdp), skip(c, w, w.ovdp)))
          count  <- TestSql.count("holding_payments")
        } yield assertTrue(
          both.map(_.status).toSet.size == 2,
          both.filter(_.status == Status.Conflict).forall(_.str("error").contains("HoldingPartClosed")),
          count == 1
        )
      },
      test("each part of the redemption is recorded from its own account") {
        for {
          _      <- on("2026-12-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- held(c, w)
          _      <- setUp(c, w)
          r1     <- record(c, w, w.ovdp, date = "2026-12-09", tpe = "Redemption")
          r2     <- record(c, w, w.inzhur, date = "2026-12-09", tpe = "Redemption")
          e1     <- c.get(s"/api/entries/${r1.str("entry").getOrElse("0")}")
          e2     <- c.get(s"/api/entries/${r2.str("entry").getOrElse("0")}")
          mid    <- schedule(c, w)
          r3     <- skip(c, w, w.broker, date = "2026-12-09", tpe = "Redemption")
          after  <- schedule(c, w)
          units  <- balanceOf(c, w.ovdp, w.bond)
          cash   <- balanceOf(c, w.black, w.uah)
          redeem = (r: TestResponse) => payments(r).find(p => field(p, "type").contains("Redemption")).get
        } yield {
          val p1 = postingsOf(e1)
          val p2 = postingsOf(e2)
          assertTrue(
            r1.status == Status.Created,
            r3.str("status").contains("Skipped"),
            e1.str("kind").contains("Exchange"),
            p1.size == 4,
            p1(0) == (w.ovdp, w.bond, "-20", Some(w.subject)),
            p1(1)._3 == "20",
            p1(2)._3 == "-20000.00",
            p1(3) == (w.black, w.uah, "20000.00", Some(w.subject)),
            p2(0) == (w.inzhur, w.bond, "-10", Some(w.subject)),
            p2(3) == (w.inzhur, w.uah, "10000.00", Some(w.subject)),
            field(redeem(mid), "status").contains("Due"),
            field(redeem(after), "status").contains("Closed"),
            amountsOf(redeem(after)) == List("30000.00", "30000.00"),
            units == "0",
            cash == "20000.00"
          )
        }
      },
      test("a part is reinvested on its own and a coupon part cannot be") {
        for {
          _       <- on("2026-06-21")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          uah     <- asset(c, "Fiat", "UAH").map(id)
          fund    <- asset(c, "Fund", "INZHUR").map(id)
          inzhur  <- account(c, "Asset", "Inzhur", List(uah, fund)).map(id)
          broker  <- account(c, "Asset", "ICU Broker", List(uah, fund)).map(id)
          capital <- account(c, "Equity", "Капітал").map(id)
          income  <- account(c, "Income", "Дивіденди").map(id)
          sub     <- c.post("/api/subjects", s"""{"name":"Inzhur REIT","link":{"type":"Asset","asset":"$fund"},"tags":[]}""").map(id)
          _       <- entry(c, "2026-01-05T10:00:00Z", List((inzhur, fund, "100"), (capital, fund, "-100")))
          _       <- entry(c, "2026-01-05T10:00:00Z", List((broker, fund, "50"), (capital, fund, "-50")))
          _       <- c.put(
            s"/api/assets/$fund/distributions",
            s"""{"frequency":"Monthly","payments":[{"recordDate":"2026-05-31","payDate":"2026-06-20","amount":"1.10","asset":"$uah"}]}"""
          )
          _ <- c.put(s"/api/subjects/$sub/holding", s"""{"payouts":[],"incomeAccount":"$income","taxes":[]}""")
          path = s"/api/subjects/$sub/holding/payments"
          one <- c.post(
            path,
            s"""{"date":"2026-06-20","type":"Distribution","account":"$inzhur","reinvest":{"units":"9","cost":"100","account":"$inzhur"}}"""
          )
          two   <- c.post(path, s"""{"date":"2026-06-20","type":"Distribution","account":"$broker"}""")
          after <- c.get(s"/api/subjects/$sub/holding/schedule")
          fundB <- balanceOf(c, inzhur, fund)
          uahB  <- balanceOf(c, broker, uah)
        } yield {
          val byAccount = objects(objects(after.at("payments")).head.get("parts")).map(p => field(p, "account").get -> p).toMap
          assertTrue(
            one.status == Status.Created,
            one.str("reinvested").contains("9"),
            one.str("net").contains("110.00"),
            two.status == Status.Created,
            two.str("net").contains("55.00"),
            two.str("reinvested").isEmpty || two.at("reinvested").contains(Json.Null),
            field(byAccount(inzhur), "reinvested").contains("9"),
            byAccount(broker).get("reinvested").forall(_ == Json.Null),
            fundB == "109",
            uahB == "55.00"
          )
        }
      },
      test("an imported coupon is linked as income, keeps its inflow, and leaves history") {
        for {
          _           <- on("2026-06-12")
          routes      <- fixture
          (c, _)      <- member(routes, "alice")
          w           <- world(c)
          _           <- held(c, w)
          _           <- setUp(c, w)
          (imp, ver)  <- imported(c, w, w.black, "1657.00", "2026-06-10")
          r           <- link(c, w, w.ovdp, imp, ver)
          e           <- c.get(s"/api/entries/$imp")
          versions    <- c.get(s"/api/entries/$imp/versions")
          after       <- schedule(c, w)
          black       <- balanceOf(c, w.black, w.uah)
          stored      <- TestSql.strings("SELECT linked_version FROM holding_payments")
          report      <- c.get(s"/api/subjects/${w.subject}/report?period=Year")
          reopened    <- reopen(c, w, w.ovdp)
          restored    <- c.get(s"/api/entries/$imp")
          history     <- c.get(s"/api/entries/$imp/versions")
          back        <- schedule(c, w)
          linkedAgain <- link(c, w, w.ovdp, imp, 3)
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("status").contains("Linked"),
          r.str("entry").contains(imp),
          r.str("net").contains("1657.00"),
          r.str("gross").contains("1657.00"),
          version(e).contains(2),
          e.str("kind").contains("Income"),
          e.str("datetime").contains("2026-06-10T09:00:00Z"),
          postingsOf(e) == List((w.black, w.uah, "1657.00", None), (w.income, w.uah, "-1657.00", Some(w.subject))),
          objects(Some(versions.json)).flatMap(o => o.get("version").map(_.toString)) == List("2", "1"),
          field(partOf(after, w.ovdp), "status").contains("Linked"),
          field(partOf(after, w.ovdp), "entry").contains(imp),
          black == "1657.00",
          stored == List("1"),
          objects(report.at("rows")).map(o => (field(o, "account").get, field(o, "amount").get)).toSet == Set((w.income, "-1657.00")),
          reopened.status == Status.Ok,
          reopened.str("status").contains("Due"),
          version(restored).contains(3),
          restored.at("kind").forall(_ == Json.Null),
          postingsOf(restored) == List((w.black, w.uah, "1657.00", None), (w.unsorted, w.uah, "-1657.00", None)),
          objects(Some(history.json)).size == 3,
          field(partOf(back, w.ovdp), "status").contains("Due"),
          linkedAgain.status == Status.Ok
        )
      },
      test("without amounts a link keeps the computed taxes and takes the gross from the inflow") {
        for {
          _          <- on("2026-06-12")
          routes     <- fixture
          (c, _)     <- member(routes, "alice")
          w          <- world(c)
          _          <- held(c, w)
          _          <- c.put(s"/api/subjects/${w.subject}/holding", settings(w, taxesJson(w), List((w.ovdp, w.black), (w.broker, w.white))))
          (imp, ver) <- imported(c, w, w.black, "1275.00", "2026-06-10", Some("Купон ОВДП"))
          r          <- link(c, w, w.ovdp, imp, ver, extra = s""","description":"Купон за червень"""")
          e          <- c.get(s"/api/entries/$imp")
          (own, v2)  <- imported(c, w, w.white, "1500.00", "2026-06-10")
          explicit   <- link(c, w, w.broker, own, v2, extra = ""","gross":"1700.00"""")
          e2         <- c.get(s"/api/entries/$own")
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("gross").contains("1656.11"),
          r.at("taxes").exists(_.toString == """["298.26","82.85"]"""),
          r.str("net").contains("1275.00"),
          e.str("description").contains("Купон за червень"),
          postingsOf(e).map(p => (p._3, p._4.nonEmpty)) == List(("1275.00", false), ("298.26", true), ("82.85", true), ("-1656.11", true)),
          explicit.status == Status.Conflict,
          explicit.str("error").contains("HoldingPaymentAmountsInvalid"),
          explicit.at("details", "field").contains(Json.Str("gross")),
          version(e2).contains(1)
        )
      },
      test("a taxed distribution is linked with the explicit gross and taxes") {
        for {
          _       <- on("2026-06-21")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          uah     <- asset(c, "Fiat", "UAH").map(id)
          fund    <- asset(c, "Fund", "INZHUR").map(id)
          inzhur  <- account(c, "Asset", "Inzhur", List(uah, fund)).map(id)
          capital <- account(c, "Equity", "Капітал").map(id)
          income  <- account(c, "Income", "Дивіденди").map(id)
          other   <- account(c, "Income", "Інші доходи").map(id)
          pdfo    <- account(c, "Expense", "ПДФО").map(id)
          levy    <- account(c, "Expense", "Військовий збір").map(id)
          sub     <- c.post("/api/subjects", s"""{"name":"Inzhur REIT","link":{"type":"Asset","asset":"$fund"},"tags":[]}""").map(id)
          _       <- entry(c, "2026-01-05T10:00:00Z", List((inzhur, fund, "100"), (capital, fund, "-100")))
          _       <- c.put(
            s"/api/assets/$fund/distributions",
            s"""{"frequency":"Monthly","payments":[{"payDate":"2026-06-20","amount":"1.10","asset":"$uah"}]}"""
          )
          taxes = s"""[{"name":"ПДФО","rate":"9","account":"$pdfo"},{"name":"Військовий збір","rate":"5","account":"$levy"}]"""
          _   <- c.put(s"/api/subjects/$sub/holding", s"""{"payouts":[],"incomeAccount":"$income","taxes":$taxes}""")
          imp <- entry(c, "2026-06-20T09:00:00Z", List((inzhur, uah, "94.60"), (other, uah, "-94.60"))).map(id)
          r   <- c.post(
            s"/api/subjects/$sub/holding/payments/link",
            s"""{"date":"2026-06-20","type":"Distribution","account":"$inzhur","entry":"$imp","version":1,"gross":"110.00","taxes":["9.90","5.50"]}"""
          )
          e <- c.get(s"/api/entries/$imp")
        } yield assertTrue(
          r.status == Status.Ok,
          postingsOf(e) == List(
            (inzhur, uah, "94.60", None),
            (pdfo, uah, "9.90", Some(sub)),
            (levy, uah, "5.50", Some(sub)),
            (income, uah, "-110.00", Some(sub))
          )
        )
      },
      test("an imported redemption is linked as an exchange") {
        for {
          _          <- on("2026-12-10")
          routes     <- fixture
          (c, _)     <- member(routes, "alice")
          w          <- world(c)
          _          <- held(c, w)
          _          <- setUp(c, w)
          (imp, ver) <- imported(c, w, w.black, "20000.00", "2026-12-09")
          r          <- link(c, w, w.ovdp, imp, ver, date = "2026-12-09", tpe = "Redemption")
          e          <- c.get(s"/api/entries/$imp")
          bond       <- balanceOf(c, w.ovdp, w.bond)
          after      <- schedule(c, w)
          taxed      <- link(c, w, w.inzhur, imp, 2, extra = ""","taxes":["1"]""", date = "2026-12-09", tpe = "Redemption")
        } yield {
          val ps = postingsOf(e)
          assertTrue(
            r.status == Status.Ok,
            e.str("kind").contains("Exchange"),
            ps.size == 4,
            ps(0) == (w.ovdp, w.bond, "-20", Some(w.subject)),
            ps(1)._2 == w.bond && ps(1)._3 == "20",
            ps(2)._2 == w.uah && ps(2)._3 == "-20000.00" && ps(2)._1 == ps(1)._1,
            ps(3) == (w.black, w.uah, "20000.00", None),
            bond == "0",
            payments(after).find(p => field(p, "type").contains("Redemption")).exists(p => parts(p).map(field(_, "status").get).contains("Linked")),
            taxed.str("error").contains("HoldingEntryLinked")
          )
        }
      },
      test("a redemption is not linked to an inflow before its pay date") {
        for {
          _          <- on("2026-12-10")
          routes     <- fixture
          (c, _)     <- member(routes, "alice")
          w          <- world(c)
          _          <- held(c, w)
          _          <- setUp(c, w)
          (early, v) <- imported(c, w, w.black, "20000.00", "2026-12-08")
          refused    <- link(c, w, w.ovdp, early, v, date = "2026-12-09", tpe = "Redemption")
          listed     <- candidates(c, w, w.ovdp, date = "2026-12-09", tpe = "Redemption")
        } yield assertTrue(
          refused.status == Status.Conflict,
          refused.str("error").contains("HoldingLinkEntryInvalid"),
          !objects(Some(listed.json)).flatMap(field(_, "entry")).contains(early)
        )
      },
      test("an entry that is not a candidate is refused and left alone") {
        for {
          _         <- on("2026-06-12")
          routes    <- fixture
          (c, _)    <- member(routes, "alice")
          w         <- world(c)
          _         <- held(c, w)
          _         <- setUp(c, w)
          transfer  <- entry(c, "2026-06-10T09:00:00Z", List((w.black, w.uah, "100"), (w.white, w.uah, "-100"))).map(id)
          outflow   <- entry(c, "2026-06-10T09:00:00Z", List((w.black, w.uah, "-100.00"), (w.unsorted, w.uah, "100.00"))).map(id)
          elsewhere <- imported(c, w, w.white, "100.00", "2026-06-10").map(_._1)
          refused   <- ZIO.foreach(List(transfer, outflow, elsewhere))(link(c, w, w.ovdp, _))
          versions  <- ZIO.foreach(List(transfer, outflow, elsewhere))(e => c.get(s"/api/entries/$e").map(version(_)))
          count     <- TestSql.count("holding_payments")
        } yield assertTrue(
          refused.forall(r => r.status == Status.Conflict && r.str("error").contains("HoldingLinkEntryInvalid")),
          versions.forall(_.contains(1)),
          count == 0
        )
      },
      test("one entry closes one part, also a recorded one") {
        for {
          _        <- on("2026-06-12")
          routes   <- fixture
          (c, _)   <- member(routes, "alice")
          w        <- world(c)
          _        <- held(c, w)
          _        <- setUp(c, w)
          recorded <- record(c, w, w.ovdp)
          entryId = recorded.str("entry").getOrElse("0")
          steal      <- link(c, w, w.inzhur, entryId)
          (imp, ver) <- imported(c, w, w.black, "828.50", "2026-06-10")
          _          <- link(c, w, w.ovdp, imp, ver, date = "2026-06-10").either
        } yield assertTrue(steal.status == Status.Conflict, steal.str("error").contains("HoldingEntryLinked"))
      },
      test("a stale version, another wallet's entry, a closed part and a part without payout are refused") {
        for {
          _            <- on("2026-06-12")
          routes       <- fixture
          (c, _)       <- member(routes, "alice")
          (x, _)       <- member(routes, "bob")
          w            <- world(c)
          theirs       <- world(x)
          _            <- held(c, w)
          _            <- setUp(c, w)
          (imp, ver)   <- imported(c, w, w.black, "1657.00", "2026-06-10")
          (foreign, _) <- imported(x, theirs, theirs.black, "1657.00", "2026-06-10")
          edit         <- c.put(
            s"/api/entries/$imp",
            s"""{"version":1,"datetime":"2026-06-10T09:00:00Z","tags":[],"postings":[{"account":"${w.black}","asset":"${w.uah}","amount":"1657.00","tags":[]},{"account":"${w.unsorted}","asset":"${w.uah}","amount":"-1657.00","tags":[]}]}"""
          )
          stale    <- link(c, w, w.ovdp, imp, ver)
          other    <- link(c, w, w.ovdp, foreign)
          noPayout <- link(c, w, w.broker, imp, 2)
          future   <- link(c, w, w.ovdp, imp, 2, date = "2026-12-09")
          unknown  <- link(c, w, w.ovdp, "12345")
          ok       <- link(c, w, w.ovdp, imp, 2)
          closed   <- link(c, w, w.ovdp, imp, 3)
          bad      <- post(c, w, "/link", """{"date":"10.06.2026","type":"Bonus","account":"1","entry":"1","version":1,"gross":"0","taxes":["-1"]}""")
        } yield assertTrue(
          edit.status == Status.Ok,
          stale.status == Status.Conflict,
          stale.str("error").contains("EntryVersionConflict"),
          other.status == Status.NotFound,
          other.str("error").contains("EntryNotFound"),
          unknown.str("error").contains("EntryNotFound"),
          noPayout.str("error").contains("HoldingPayoutMissing"),
          future.str("error").contains("HoldingPaymentNotDue"),
          ok.status == Status.Ok,
          closed.str("error").contains("HoldingPartClosed"),
          bad.status == Status.BadRequest,
          violated(bad) == List("date", "gross", "taxes[0]", "type")
        )
      },
      test("link candidates are the inflows around the pay date, the closest first, linked ones left out") {
        for {
          _        <- on("2026-06-12")
          routes   <- fixture
          (c, _)   <- member(routes, "alice")
          w        <- world(c)
          _        <- held(c, w)
          _        <- setUp(c, w)
          (a, _)   <- imported(c, w, w.black, "1657.00", "2026-06-11")
          (b, _)   <- imported(c, w, w.black, "1650.00", "2026-06-10")
          (old, _) <- imported(c, w, w.black, "1657.00", "2026-05-01", Some("Купон травня"))
          (far, _) <- imported(c, w, w.black, "1657.00", "2026-06-30")
          (low, _) <- imported(c, w, w.black, "10.00", "2026-06-20")
          _        <- imported(c, w, w.white, "1657.00", "2026-06-10")
          _        <- entry(c, "2026-06-10T09:00:00Z", List((w.black, w.uah, "1657.00"), (w.white, w.uah, "-1657.00")))
          early    <- imported(c, w, w.black, "1657.00", "2026-06-05")
          late     <- imported(c, w, w.black, "1657.00", "2026-06-25")
          near     <- candidates(c, w, w.ovdp)
          search   <- candidates(c, w, w.ovdp, Some("купон"))
          byAmount <- candidates(c, w, w.ovdp, Some("1650"))
          comma    <- candidates(c, w, w.ovdp, Some("1\u00A0657,00"))
          _        <- link(c, w, w.ovdp, a)
          after    <- candidates(c, w, w.ovdp)
          none     <- candidates(c, w, w.broker)
          noRule   <- candidates(c, w, w.inzhur)
        } yield {
          val ids = (r: TestResponse) => objects(Some(r.json)).flatMap(field(_, "entry"))
          assertTrue(
            near.status == Status.Ok,
            ids(near) == List(a, early._1, late._1, b, low),
            objects(Some(near.json)).head.get("accounts").exists(_.toString == s"""["${w.unsorted}"]"""),
            field(objects(Some(near.json)).head, "inflow").contains("1657.00"),
            ids(search) == List(old),
            ids(byAmount) == List(b),
            ids(comma).toSet == Set(a, old, far, early._1, late._1),
            ids(after) == List(early._1, late._1, b, low),
            none.status == Status.Conflict,
            none.str("error").contains("HoldingPayoutMissing"),
            noRule.status == Status.Ok,
            !ids(near).contains(far)
          )
        }
      },
      test("a part is skipped and returned, the totals leave a skipped part out") {
        for {
          _       <- on("2026-06-12")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          _       <- held(c, w)
          _       <- setUp(c, w)
          sk      <- skip(c, w, w.broker)
          again   <- skip(c, w, w.broker)
          early   <- skip(c, w, w.ovdp, date = "2026-12-09")
          mid     <- schedule(c, w)
          _       <- record(c, w, w.ovdp)
          _       <- record(c, w, w.inzhur)
          closed  <- schedule(c, w)
          back    <- reopen(c, w, w.broker)
          open    <- schedule(c, w)
          recd    <- reopen(c, w, w.ovdp)
          nothing <- reopen(c, w, w.black)
          count   <- TestSql.count("holding_payments")
        } yield assertTrue(
          sk.status == Status.Ok,
          sk.str("status").contains("Skipped"),
          sk.str("net").contains("414.25"),
          sk.at("payoutAccount").forall(_ == Json.Null),
          again.str("error").contains("HoldingPartClosed"),
          early.str("error").contains("HoldingPaymentNotDue"),
          field(partOf(mid, w.broker), "status").contains("Skipped"),
          amountsOf(coupon(mid)) == List("2485.50", "2485.50"),
          field(coupon(mid), "units").contains("30"),
          field(coupon(closed), "status").contains("Closed"),
          amountsOf(coupon(closed)) == List("2485.50", "2485.50"),
          back.status == Status.Ok,
          back.str("status").contains("Due"),
          back.str("gross").contains("414.25"),
          field(coupon(open), "status").contains("Due"),
          amountsOf(coupon(open)) == List("2899.75", "2899.75"),
          recd.status == Status.Conflict,
          recd.str("error").contains("HoldingPartNotReopenable"),
          recd.at("details", "status").contains(Json.Str("Recorded")),
          nothing.str("error").contains("HoldingPartNotReopenable"),
          count == 2
        )
      },
      test("deleting a linked entry makes its part due again") {
        for {
          _          <- on("2026-06-12")
          routes     <- fixture
          (c, _)     <- member(routes, "alice")
          w          <- world(c)
          _          <- held(c, w)
          _          <- setUp(c, w)
          (imp, ver) <- imported(c, w, w.black, "1657.00", "2026-06-10")
          _          <- link(c, w, w.ovdp, imp, ver)
          del        <- c.delete(s"/api/entries/$imp?version=2")
          after      <- schedule(c, w)
          count      <- TestSql.count("holding_payments")
        } yield assertTrue(
          del.status == Status.NoContent,
          field(partOf(after, w.ovdp), "status").contains("Due"),
          count == 0
        )
      },
      test("a rule whose account was retired can be kept, a new one cannot") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setUp(c, w)
          _      <- c.post(s"/api/accounts/${w.ovdp}/retire")
          kept   <- c.put(s"/api/subjects/${w.subject}/holding", settings(w, rules = List((w.ovdp, w.white))))
          added  <- c.put(s"/api/subjects/${w.subject}/holding", settings(w, rules = List((w.ovdp, w.white), (w.broker, w.black))))
          _      <- c.post(s"/api/accounts/${w.inzhur}/retire")
          fresh  <- c.put(
            s"/api/subjects/${w.subject}/holding",
            settings(w, rules = List((w.ovdp, w.white), (w.broker, w.black), (w.inzhur, w.black)))
          )
          rules <- TestSql.count("holding_payouts")
        } yield assertTrue(
          kept.status == Status.Ok,
          added.status == Status.Ok,
          fresh.status == Status.Conflict,
          fresh.at("details", "field").contains(Json.Str("payouts[2].account")),
          rules == 2
        )
      },
      test("removing the settings drops the rules and keeps the closed parts") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- held(c, w)
          _      <- setUp(c, w)
          _      <- record(c, w, w.ovdp)
          _      <- skip(c, w, w.broker)
          gone   <- c.delete(s"/api/subjects/${w.subject}/holding")
          rules  <- TestSql.count("holding_payouts")
          rows   <- TestSql.count("holding_payments")
          again  <- c.put(s"/api/subjects/${w.subject}/holding", settings(w))
          after  <- schedule(c, w)
        } yield assertTrue(
          gone.status == Status.NoContent,
          rules == 0,
          rows == 2,
          again.status == Status.Ok,
          parts(coupon(after)).map(field(_, "status").get) == List("Recorded", "Due", "Skipped"),
          parts(coupon(after)).map(field(_, "payoutAccount")) == List(Some(w.black), Some(w.inzhur), None)
        )
      },
      test("the overview lists a partly closed due payment with all its parts") {
        for {
          _      <- on("2026-06-12")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- held(c, w)
          _      <- setUp(c, w)
          _      <- record(c, w, w.ovdp)
          r      <- c.get("/api/holdings")
        } yield {
          val due = objects(objects(Some(r.json)).head.get("due"))
          assertTrue(
            due.map(p => (field(p, "date").get, field(p, "status").get)) == List(("2026-06-10", "Due")),
            parts(due.head).map(field(_, "status").get) == List("Recorded", "Due", "Due")
          )
        }
      },
      test("unknown and foreign subjects, and holdings without settings, are not found on the new routes") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          theirs <- world(x)
          mine  = s"/api/subjects/${w.subject}/holding/payments"
          other = s"/api/subjects/${theirs.subject}/holding/payments"
          body  = s"""{"date":"2026-06-10","type":"Coupon","account":"${w.ovdp}"}"""
          linkB = s"""{"date":"2026-06-10","type":"Coupon","account":"${w.ovdp}","entry":"1","version":1}"""
          foreign <- ZIO.foreach(List(
            c.post(s"$other/link", linkB),
            c.post(s"$other/skip", body),
            c.post(s"$other/reopen", body),
            c.get(s"$other/candidates?date=2026-06-10&type=Coupon&account=${w.ovdp}")
          ))(identity)
          bare <- ZIO.foreach(List(
            c.post(s"$mine/link", linkB),
            c.post(s"$mine/skip", body),
            c.post(s"$mine/reopen", body),
            c.get(s"$mine/candidates?date=2026-06-10&type=Coupon&account=${w.ovdp}")
          ))(identity)
          invalid <- c.get(s"$mine/candidates?date=10.06&type=Bonus&account=x")
          skipBad <- c.post(s"$mine/skip", """{"date":"x","type":"Coupon","account":"1"}""")
        } yield assertTrue(
          foreign.forall(r => r.status == Status.NotFound && r.str("error").contains("SubjectNotFound")),
          bare.forall(r => r.status == Status.NotFound && r.str("error").contains("HoldingSettingsNotFound")),
          invalid.status == Status.BadRequest,
          violated(invalid) == List("account", "date", "type"),
          skipBad.status == Status.BadRequest,
          violated(skipBad) == List("date")
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
