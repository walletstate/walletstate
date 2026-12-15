package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object DepositsSpec extends ZIOSpecDefault {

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

  private def asset(c: TestApp.Caller, ticker: String) =
    c.post("/api/assets", s"""{"type":"Fiat","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def account(c: TestApp.Caller, tpe: String, name: String, assets: List[String] = Nil) =
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""")

  private def subject(c: TestApp.Caller, name: String, link: Option[String]) =
    c.post("/api/subjects", s"""{"name":"$name"${link.fold("")(a => s""","link":{"type":"Account","account":"$a"}""")},"tags":[]}""")

  private def entry(c: TestApp.Caller, at: String, postings: List[(String, String, String)]) = {
    val ps = postings.map((a, s, amount) => s"""{"account":"$a","asset":"$s","amount":"$amount","tags":[]}""").mkString(",")
    c.post("/api/entries", s"""{"datetime":"$at","tags":[],"postings":[$ps]}""")
  }

  private final case class World(
      uah: String,
      deposit: String,
      source: String,
      income: String,
      pdfo: String,
      levy: String,
      black: String,
      subject: String
  )

  // «Mono депозит березень» holding 12 000 UAH from 6 March 2026.
  private def world(c: TestApp.Caller, funded: Boolean = true): Task[World] =
    for {
      uah     <- asset(c, "UAH").map(id)
      deposit <- account(c, "Asset", "Mono депозит березень", List(uah)).map(id)
      source  <- account(c, "Asset", "Готівка").map(id)
      income  <- account(c, "Income", "Відсотки").map(id)
      pdfo    <- account(c, "Expense", "ПДФО").map(id)
      levy    <- account(c, "Expense", "Військовий збір").map(id)
      black   <- account(c, "Asset", "Mono Black", List(uah)).map(id)
      sub     <- subject(c, "Депозит Mono березень", Some(deposit)).map(id)
      _       <- ZIO.when(funded)(entry(c, "2026-03-06T10:00:00Z", List((deposit, uah, "12000"), (source, uah, "-12000"))))
    } yield World(uah, deposit, source, income, pdfo, levy, black, sub)

  private def taxesJson(w: World, pdfo: Option[String] = None): String =
    s"""[{"name":"ПДФО","rate":"18","account":"${pdfo.getOrElse(w.pdfo)}"},{"name":"Військовий збір","rate":"5","account":"${w.levy}"}]"""

  private def terms(
      w: World,
      openedOn: String = "2026-03-06",
      term: String = """{"count":12,"unit":"Month"}""",
      autoRenew: Boolean = true,
      rates: String = """[{"from":"2026-03-06","rate":"14"}]""",
      period: String = "Monthly",
      to: String = "Capitalize",
      payout: Option[String] = None,
      income: Option[String] = None,
      taxes: Option[String] = None,
      asset: Option[String] = None
  ): String =
    s"""{"asset":"${asset.getOrElse(w.uah)}","openedOn":"$openedOn","term":$term,"autoRenew":$autoRenew,"rates":$rates,"dayCount":"Actual365",""" +
      s""""interestPeriod":"$period","interestTo":"$to"${payout.fold("")(p => s""","payoutAccount":"$p"""")},""" +
      s""""incomeAccount":"${income.getOrElse(w.income)}","taxes":${taxes.getOrElse(taxesJson(w))}}"""

  private def setTerms(c: TestApp.Caller, subject: String, body: String) = c.put(s"/api/subjects/$subject/deposit", body)

  private def schedule(c: TestApp.Caller, subject: String, until: Option[String] = None) =
    c.get(s"/api/subjects/$subject/deposit/schedule${until.fold("")(u => s"?until=$u")}")

  private def record(c: TestApp.Caller, subject: String, body: String) = c.post(s"/api/subjects/$subject/deposit/accruals", body)

  private def dueOf(o: Json.Obj): List[Json.Obj] = objects(o.get("due"))

  private def periods(r: TestResponse): List[Json.Obj] = objects(Some(r.json))

  private def amountsOf(p: Json.Obj): List[String] =
    (p.get("gross").toList ++ p.get("taxes").toList.flatMap { case Json.Arr(xs) => xs.toList; case _ => Nil } ++ p.get("net").toList).collect {
      case Json.Str(s) => s
    }

  private def postingsOf(r: TestResponse): List[(String, String, Option[String])] =
    objects(r.at("postings")).map(p => (field(p, "account").get, field(p, "amount").get, field(p, "subject")))

  private def balanceOf(c: TestApp.Caller, account: String): Task[String] =
    c.get(s"/api/balances?account=$account").map(r => objects(Some(r.json)).headOption.flatMap(field(_, "amount")).getOrElse("0"))

  private def fixture = TestApp.routes()

  private def globalAsset(n: Long, ticker: String): Task[String] =
    TestSql
      .execute(
        s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES ($n, 'Global', NULL, 'Fiat', '$ticker', '$ticker', true)"
      )
      .as(n.toString)

  def spec =
    (suite("Deposits")(
      test("member turns a subject into a deposit, replaces and removes its terms") {
        for {
          _       <- on("2026-04-10")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          before  <- c.get("/api/subjects")
          set     <- setTerms(c, w.subject, terms(w, rates = """[{"from":"2026-05-01","rate":"12"},{"from":"2026-03-06","rate":"14"}]"""))
          read    <- c.get(s"/api/subjects/${w.subject}/deposit")
          after   <- c.get("/api/subjects")
          again   <- setTerms(c, w.subject, terms(w, rates = """[{"from":"2026-03-06","rate":"15.5"}]""", term = "null", autoRenew = false))
          gone    <- c.delete(s"/api/subjects/${w.subject}/deposit")
          missing <- c.get(s"/api/subjects/${w.subject}/deposit")
          last    <- c.get("/api/subjects")
          rates   <- TestSql.count("deposit_rates")
          taxes   <- TestSql.count("deposit_taxes")
        } yield assertTrue(
          objects(Some(before.json)).flatMap(field(_, "kind")) == List("General"),
          set.status == Status.Ok,
          set.str("subject").contains(w.subject),
          set.str("account").contains(w.deposit),
          set.str("interestTo").contains("Capitalize"),
          set.at("taxes").exists(_.toString ==
            s"""[{"name":"ПДФО","rate":"18","account":"${w.pdfo}"},{"name":"Військовий збір","rate":"5","account":"${w.levy}"}]"""),
          set.at("rates").exists(_.toString == """[{"from":"2026-03-06","rate":"14"},{"from":"2026-05-01","rate":"12"}]"""),
          read.status == Status.Ok,
          read.at("taxes").map(_.toString) == set.at("taxes").map(_.toString),
          objects(Some(after.json)).flatMap(field(_, "kind")) == List("Deposit"),
          again.status == Status.Ok,
          again.at("term").contains(Json.Null),
          again.at("autoRenew").contains(Json.Bool(false)),
          gone.status == Status.NoContent,
          missing.status == Status.NotFound,
          missing.str("error").contains("DepositTermsNotFound"),
          objects(Some(last.json)).flatMap(field(_, "kind")) == List("General"),
          objects(Some(last.json)).flatMap(o => o.get("link").map(_.toString)).forall(_.contains(w.deposit)),
          rates == 0,
          taxes == 0
        )
      },
      test("a subject needs its own active asset account that no other deposit uses") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          liab    <- account(c, "Liability", "Кредит").map(id)
          retired <- account(c, "Asset", "Старий").map(id)
          none    <- subject(c, "Без рахунку", None).map(id)
          byAsset <- c.post("/api/subjects", s"""{"name":"На активі","link":{"type":"Asset","asset":"${w.uah}"},"tags":[]}""").map(id)
          byLiab  <- subject(c, "На кредиті", Some(liab)).map(id)
          byOld   <- subject(c, "На старому", Some(retired)).map(id)
          _       <- c.post(s"/api/accounts/$retired/retire")
          mine    <- setTerms(c, w.subject, terms(w))
          twin    <- subject(c, "Двійник", Some(w.deposit)).map(id)
          refused <- ZIO.foreach(List(none, byAsset, byLiab, byOld, twin))(s => setTerms(c, s, terms(w)))
          count   <- TestSql.count("deposit_terms")
        } yield assertTrue(
          mine.status == Status.Ok,
          refused.forall(r => r.status == Status.Conflict && r.str("error").contains("DepositAccountInvalid")),
          refused.size == 5,
          count == 1
        )
      },
      test("the link of a deposit cannot change, its name can") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          other  <- account(c, "Asset", "Інший").map(id)
          _      <- setTerms(c, w.subject, terms(w))
          link = s""","link":{"type":"Account","account":"${w.deposit}"}"""
          moved    <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"Депозит","link":{"type":"Account","account":"$other"},"tags":[]}""")
          unlinked <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"Депозит","tags":[]}""")
          renamed  <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"Депозит новий"$link,"tags":[]}""")
          _        <- c.delete(s"/api/subjects/${w.subject}/deposit")
          free     <- c.put(s"/api/subjects/${w.subject}", s"""{"name":"Депозит новий","link":{"type":"Account","account":"$other"},"tags":[]}""")
          _        <- setTerms(c, w.subject, terms(w))
          direct   <- TestSql.execute(s"UPDATE subjects SET link_account_id = ${w.deposit} WHERE id = ${w.subject}").either
        } yield assertTrue(
          moved.status == Status.Conflict,
          moved.str("error").contains("SubjectLinkLocked"),
          unlinked.str("error").contains("SubjectLinkLocked"),
          renamed.status == Status.Ok,
          renamed.str("kind").contains("Deposit"),
          free.status == Status.Ok,
          direct.isLeft
        )
      },
      test("references must be of the right type and available") {
        for {
          routes        <- fixture
          (c, _)        <- member(routes, "alice")
          w             <- world(c)
          usd           <- asset(c, "USD").map(id)
          closed        <- account(c, "Expense", "Закритий податок").map(id)
          _             <- c.post(s"/api/accounts/$closed/retire")
          cash          <- account(c, "Asset", "Гривнева", List(w.uah)).map(id)
          asIncome      <- setTerms(c, w.subject, terms(w, income = Some(w.pdfo)))
          retiredTax    <- setTerms(c, w.subject, terms(w, taxes = Some(taxesJson(w, Some(closed)))))
          incomeTax     <- setTerms(c, w.subject, terms(w, taxes = Some(taxesJson(w, Some(w.income)))))
          selfPayout    <- setTerms(c, w.subject, terms(w, to = "Payout", payout = Some(w.deposit)))
          expensePayout <- setTerms(c, w.subject, terms(w, to = "Payout", payout = Some(w.pdfo)))
          unsupported   <- setTerms(c, w.subject, terms(w, asset = Some(usd)))
          unknown       <- setTerms(c, w.subject, terms(w, asset = Some("12345")))
          payoutOk      <- setTerms(c, w.subject, terms(w, to = "Payout", payout = Some(cash)))
          count         <- TestSql.count("deposit_terms")
        } yield assertTrue(
          List(asIncome, retiredTax, incomeTax, selfPayout, expensePayout, unsupported, unknown).forall(r =>
            r.status == Status.Conflict && r.str("error").contains("DepositReferenceInvalid")
          ),
          asIncome.at("details", "field").contains(Json.Str("incomeAccount")),
          retiredTax.at("details", "field").contains(Json.Str("taxes[0].account")),
          incomeTax.at("details", "field").contains(Json.Str("taxes[0].account")),
          selfPayout.at("details", "field").contains(Json.Str("payoutAccount")),
          expensePayout.at("details", "field").contains(Json.Str("payoutAccount")),
          unsupported.at("details", "field").contains(Json.Str("asset")),
          unknown.at("details", "field").contains(Json.Str("asset")),
          payoutOk.status == Status.Ok,
          count == 1
        )
      },
      test("an update keeps the asset it already has when it was disabled since") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          _      <- c.post(s"/api/wallet-assets/${w.uah}/disable")
          kept   <- setTerms(c, w.subject, terms(w, rates = """[{"from":"2026-03-06","rate":"13"}]"""))
          _      <- c.delete(s"/api/subjects/${w.subject}/deposit")
          fresh  <- setTerms(c, w.subject, terms(w))
        } yield assertTrue(
          kept.status == Status.Ok,
          fresh.status == Status.Conflict,
          fresh.at("details", "field").contains(Json.Str("asset"))
        )
      },
      test("invalid bodies are reported together and store nothing") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          bad    <- setTerms(
            c,
            w.subject,
            terms(
              w,
              term = "null",
              rates = """[{"from":"2026-03-06","rate":"1200"}]""",
              taxes = Some(s"""[{"name":"ПДФО","rate":"18","account":"${w.pdfo}"},{"name":"пдфо","rate":"5","account":"${w.levy}"}]""")
            )
          )
          count <- TestSql.count("deposit_terms")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad) == List("autoRenew", "rates[0].rate", "taxes[1].name"),
          count == 0
        )
      },
      test("another wallet's subject is not found") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          read   <- x.get(s"/api/subjects/${w.subject}/deposit")
          set    <- setTerms(x, w.subject, terms(w))
          sched  <- schedule(x, w.subject)
          rec    <- record(x, w.subject, """{"to":"2026-04-06"}""")
          del    <- x.delete(s"/api/subjects/${w.subject}/deposit")
        } yield assertTrue(List(read, set, sched, rec, del).forall(r => r.status == Status.NotFound && r.str("error").contains("SubjectNotFound")))
      },
      test("monthly capitalized deposit: the first period is due, the second is projected") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          r      <- schedule(c, w.subject, Some("2026-06-06"))
          early  <- schedule(c, w.subject, Some("2026-03-05"))
          noTerm <- schedule(c, "999")
        } yield {
          val ps = periods(r)
          assertTrue(
            r.status == Status.Ok,
            ps.size == 3,
            field(ps.head, "from").contains("2026-03-06"),
            field(ps.head, "to").contains("2026-04-06"),
            field(ps.head, "status").contains("Due"),
            amountsOf(ps.head) == List("142.68", "25.68", "7.13", "109.87"),
            field(ps(1), "status").contains("Upcoming"),
            amountsOf(ps(1)).head == "139.35",
            ps.head.get("entry").forall(_ == Json.Null),
            early.status == Status.Ok,
            periods(early).isEmpty,
            noTerm.status == Status.NotFound
          )
        }
      },
      test("balance changes mid-period count from their day and a payout leaves the balance alone") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- entry(c, "2026-03-16T10:00:00Z", List((w.deposit, w.uah, "10000"), (w.source, w.uah, "-10000")))
          _      <- setTerms(c, w.subject, terms(w, to = "Payout", payout = Some(w.black)))
          r      <- schedule(c, w.subject, Some("2026-05-06"))
        } yield {
          val ps = periods(r)
          // 10 days on 12 000 and 21 days on 22 000; the second period starts from 22 000 without the payout
          assertTrue(amountsOf(ps.head).head == "223.23", amountsOf(ps(1)).head == "253.15")
        }
      },
      test("an accrual is recorded at 12:00 in the wallet's zone") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- c.setZone("America/New_York")
          _      <- setTerms(c, w.subject, terms(w))
          r      <- record(c, w.subject, """{"to":"2026-04-06"}""")
          e      <- c.get(s"/api/entries/${r.str("entry").getOrElse("0")}")
        } yield assertTrue(r.status == Status.Created, e.str("datetime").contains("2026-04-06T16:00:00Z"))
      },
      test("recording an accrual creates the income entry with the subject on income and taxes") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          r      <- record(c, w.subject, """{"to":"2026-04-06","description":"Відсотки за березень"}""")
          e      <- c.get(s"/api/entries/${r.str("entry").getOrElse("0")}")
          after  <- schedule(c, w.subject, Some("2026-06-06"))
          report <- c.get(s"/api/subjects/${w.subject}/report?period=Year")
          bal    <- balanceOf(c, w.deposit)
        } yield assertTrue(
          r.status == Status.Created,
          r.str("status").contains("Recorded"),
          e.str("kind").contains("Income"),
          e.str("datetime").contains("2026-04-06T09:00:00Z"),
          e.at("zone").isEmpty,
          e.str("description").contains("Відсотки за березень"),
          postingsOf(e) == List(
            (w.deposit, "109.87", None),
            (w.pdfo, "25.68", Some(w.subject)),
            (w.levy, "7.13", Some(w.subject)),
            (w.income, "-142.68", Some(w.subject))
          ),
          bal == "12109.87",
          field(periods(after).head, "status").contains("Recorded"),
          amountsOf(periods(after).head) == List("142.68", "25.68", "7.13", "109.87"),
          field(periods(after)(1), "status").contains("Upcoming"),
          amountsOf(periods(after)(1)).head == "139.35",
          objects(report.at("rows")).map(o => (field(o, "account").get, field(o, "amount").get)).toSet ==
            Set((w.income, "-142.68"), (w.pdfo, "25.68"), (w.levy, "7.13"))
        )
      },
      test("amounts can be corrected, and missing taxes follow the gross") {
        for {
          _      <- on("2026-05-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          r      <- record(c, w.subject, """{"to":"2026-04-06","gross":"142.70","taxes":["25.69","7.14"]}""")
          bad    <- record(c, w.subject, """{"to":"2026-05-06","gross":"10","taxes":["6","5"]}""")
          count  <- record(c, w.subject, """{"to":"2026-05-06","gross":"10","taxes":["1"]}""")
          fineG  <- record(c, w.subject, """{"to":"2026-05-06","gross":"10.001","taxes":["1","1"]}""")
          fineT  <- record(c, w.subject, """{"to":"2026-05-06","gross":"10","taxes":["1","0.123"]}""")
          mixed  <- record(c, w.subject, """{"to":"2026-05-06","gross":"100"}""")
          bal    <- balanceOf(c, w.deposit)
        } yield assertTrue(
          r.status == Status.Created,
          amountsOf(r.json.asInstanceOf[Json.Obj]) == List("142.70", "25.69", "7.14", "109.87"),
          bad.status == Status.Conflict,
          bad.str("error").contains("DepositAccrualAmountsInvalid"),
          bad.at("details", "field").contains(Json.Str("gross")),
          count.status == Status.Conflict,
          count.str("error").contains("DepositAccrualAmountsInvalid"),
          count.at("details", "field").contains(Json.Str("taxes")),
          fineG.at("details", "field").contains(Json.Str("gross")),
          fineT.at("details", "field").contains(Json.Str("taxes[1]")),
          fineT.str("error").contains("DepositAccrualAmountsInvalid"),
          mixed.status == Status.Created,
          amountsOf(mixed.json.asInstanceOf[Json.Obj]) == List("100", "18.00", "5.00", "77.00"),
          bal == "12186.87"
        )
      },
      test("computed taxes that leave nothing are refused when only the gross is given") {
        for {
          _      <- on("2026-05-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          big = s"""[{"name":"А","rate":"60","account":"${w.pdfo}"},{"name":"Б","rate":"50","account":"${w.levy}"}]"""
          _     <- setTerms(c, w.subject, terms(w, taxes = Some(big)))
          r     <- record(c, w.subject, """{"to":"2026-04-06","gross":"100"}""")
          count <- TestSql.count("deposit_accruals")
        } yield assertTrue(
          r.status == Status.Conflict,
          r.str("error").contains("DepositAccrualAmountsInvalid"),
          r.at("details", "field").contains(Json.Str("gross")),
          count == 0
        )
      },
      test("a payout goes to the other account and the deposit balance stays") {
        for {
          _      <- on("2026-05-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w, to = "Payout", payout = Some(w.black)))
          r      <- record(c, w.subject, """{"to":"2026-04-06"}""")
          dep    <- balanceOf(c, w.deposit)
          black  <- balanceOf(c, w.black)
          _      <- c.post(s"/api/accounts/${w.black}/retire")
          next   <- record(c, w.subject, """{"to":"2026-05-06"}""")
        } yield assertTrue(
          r.status == Status.Created,
          dep == "12000",
          black == "109.87",
          next.status == Status.Conflict,
          next.str("error").contains("EntryAccountRetired")
        )
      },
      test("a period is recorded once, also under concurrent requests, and deleting the entry frees it") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          both   <- ZIO.collectAllPar(List.fill(2)(record(c, w.subject, """{"to":"2026-04-06"}""")))
          again  <- record(c, w.subject, """{"to":"2026-04-06"}""")
          links  <- TestSql.count("deposit_accruals")
          made = both.find(_.status == Status.Created).flatMap(_.str("entry")).getOrElse("")
          del    <- c.delete(s"/api/entries/$made?version=1")
          freed  <- schedule(c, w.subject, Some("2026-04-06"))
          links2 <- TestSql.count("deposit_accruals")
          redo   <- record(c, w.subject, """{"to":"2026-04-06"}""")
        } yield assertTrue(
          both.map(_.status).toSet == Set(Status.Created, Status.Conflict),
          both.filter(_.status == Status.Conflict).forall(_.str("error").contains("DepositAccrualRecorded")),
          again.str("error").contains("DepositAccrualRecorded"),
          links == 1,
          del.status == Status.NoContent,
          field(periods(freed).head, "status").contains("Due"),
          amountsOf(periods(freed).head) == List("142.68", "25.68", "7.13", "109.87"),
          links2 == 0,
          redo.status == Status.Created
        )
      },
      test("an edited entry changes the amounts of its recorded period") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          r      <- record(c, w.subject, """{"to":"2026-04-06"}""")
          ps = s"""[{"account":"${w.deposit}","asset":"${w.uah}","amount":"115.5","tags":[]},
                   |{"account":"${w.pdfo}","asset":"${w.uah}","amount":"27","subject":"${w.subject}","tags":[]},
                   |{"account":"${w.levy}","asset":"${w.uah}","amount":"7.5","subject":"${w.subject}","tags":[]},
                   |{"account":"${w.income}","asset":"${w.uah}","amount":"-150","subject":"${w.subject}","tags":[]}]""".stripMargin
          edit <- c.put(
            s"/api/entries/${r.str("entry").get}",
            s"""{"version":1,"datetime":"2026-04-06T09:00:00Z","kind":"Income","tags":[],"postings":$ps}"""
          )
          after <- schedule(c, w.subject, Some("2026-04-06"))
        } yield assertTrue(edit.status == Status.Ok, amountsOf(periods(after).head) == List("150", "27", "7.5", "115.5"))
      },
      test("future periods, unknown periods and missing rates are refused") {
        for {
          _       <- on("2026-04-10")
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c)
          _       <- setTerms(c, w.subject, terms(w))
          future  <- record(c, w.subject, """{"to":"2026-05-06"}""")
          unknown <- record(c, w.subject, """{"to":"2026-04-07"}""")
          noTerms <- record(c, "999", """{"to":"2026-04-07"}""")
          bare    <- c.post(s"/api/subjects/${w.subject}/deposit/accruals", """{"to":"nope","gross":"-1","taxes":["-1"]}""")
          _       <- setTerms(c, w.subject, terms(w, rates = "[]"))
          rate    <- record(c, w.subject, """{"to":"2026-04-06"}""")
          whole   <- record(c, w.subject, """{"to":"2026-04-06","gross":"100"}""")
          count   <- TestSql.count("deposit_accruals")
        } yield assertTrue(
          future.status == Status.Conflict && future.str("error").contains("DepositAccrualNotDue"),
          unknown.status == Status.NotFound && unknown.str("error").contains("DepositPeriodNotFound"),
          noTerms.str("error").contains("SubjectNotFound"),
          bare.status == Status.BadRequest,
          violated(bare) == List("gross", "taxes[0]", "to"),
          rate.status == Status.Conflict && rate.str("error").contains("DepositRateMissing"),
          whole.status == Status.Created,
          count == 1
        )
      },
      test("terms removed keep the recorded interest, and set again they see it") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          r      <- record(c, w.subject, """{"to":"2026-04-06"}""")
          gone   <- c.delete(s"/api/subjects/${w.subject}/deposit")
          e      <- c.get(s"/api/entries/${r.str("entry").get}")
          _      <- setTerms(c, w.subject, terms(w))
          sched  <- schedule(c, w.subject, Some("2026-04-06"))
        } yield assertTrue(
          gone.status == Status.NoContent,
          postingsOf(e).count(_._3.contains(w.subject)) == 3,
          field(periods(sched).head, "status").contains("Recorded")
        )
      },
      test("the overview lists the wallet's deposits with maturity and dues") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          fixed  <- account(c, "Asset", "Короткий", List(w.uah)).map(id)
          short  <- subject(c, "Короткий", Some(fixed)).map(id)
          open   <- account(c, "Asset", "Скарбничка", List(w.uah)).map(id)
          jar    <- subject(c, "Скарбничка", Some(open)).map(id)
          theirs <- world(x)
          _      <- setTerms(c, w.subject, terms(w, openedOn = "2025-03-06", rates = """[{"from":"2025-03-06","rate":"14"}]"""))
          _      <- setTerms(
            c,
            short,
            terms(
              w,
              openedOn = "2026-01-06",
              term = """{"count":3,"unit":"Month"}""",
              autoRenew = false,
              rates = """[{"from":"2026-01-06","rate":"10"}]""",
              asset = Some(w.uah)
            )
          )
          _     <- setTerms(c, jar, terms(w, openedOn = "2026-03-01", term = "null", autoRenew = false, rates = "[]"))
          _     <- setTerms(x, theirs.subject, terms(theirs))
          r     <- c.get("/api/deposits")
          other <- x.get("/api/deposits")
          none  <- member(routes, "carol").flatMap((z, _) => z.get("/api/deposits"))
        } yield {
          val byName = objects(Some(r.json)).map(o => field(o.get("subject").get.asInstanceOf[Json.Obj], "name").get -> o).toMap
          def str(o: Json.Obj, k: String): Option[String] = field(o, k)
          val renewing                                    = byName("Депозит Mono березень")
          val matured                                     = byName("Короткий")
          val saving                                      = byName("Скарбничка")
          assertTrue(
            r.status == Status.Ok,
            byName.keySet == Set("Депозит Mono березень", "Короткий", "Скарбничка"),
            str(renewing, "termStart").contains("2026-03-06"),
            str(renewing, "nextMaturity").contains("2027-03-06"),
            renewing.get("matured").contains(Json.Bool(false)),
            str(renewing, "currentRate").contains("14"),
            dueOf(renewing).size == 13,
            dueOf(renewing).forall(p => field(p, "status").contains("Due")),
            dueOf(renewing).headOption.flatMap(field(_, "to")).contains("2025-04-06"),
            matured.get("matured").contains(Json.Bool(true)),
            matured.get("nextMaturity").contains(Json.Null),
            str(matured, "termStart").contains("2026-01-06"),
            dueOf(matured).size == 3,
            saving.get("nextMaturity").contains(Json.Null),
            saving.get("currentRate").contains(Json.Null),
            saving.get("nextAccrual").exists(_.toString.contains("2026-04-01")),
            objects(Some(other.json)).size == 1,
            objects(Some(none.json)).isEmpty
          )
        }
      },
      test("on a maturity day the next maturity is that day, renewing or not") {
        for {
          _      <- on("2026-03-06")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          fixed  <- account(c, "Asset", "Короткий", List(w.uah)).map(id)
          short  <- subject(c, "Короткий", Some(fixed)).map(id)
          _      <- setTerms(c, w.subject, terms(w, openedOn = "2025-03-06", rates = """[{"from":"2025-03-06","rate":"14"}]"""))
          _      <- setTerms(
            c,
            short,
            terms(w, openedOn = "2025-03-06", autoRenew = false, rates = """[{"from":"2025-03-06","rate":"14"}]""")
          )
          r <- c.get("/api/deposits")
        } yield {
          val byName = (r: TestResponse) => objects(Some(r.json)).map(o => field(o.get("subject").get.asInstanceOf[Json.Obj], "name").get -> o).toMap
          val day    = byName(r)
          assertTrue(
            field(day("Депозит Mono березень"), "nextMaturity").contains("2026-03-06"),
            field(day("Депозит Mono березень"), "termStart").contains("2025-03-06"),
            field(day("Короткий"), "nextMaturity").contains("2026-03-06"),
            day("Короткий").get("matured").contains(Json.Bool(false))
          )
        }
      },
      test("replacing terms cannot move a recorded period, a rate-only change can") {
        for {
          _      <- on("2026-04-10")
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- setTerms(c, w.subject, terms(w))
          _      <- record(c, w.subject, """{"to":"2026-04-06"}""")
          moved  <- setTerms(c, w.subject, terms(w, openedOn = "2026-03-10", rates = """[{"from":"2026-03-10","rate":"14"}]"""))
          kept   <- c.get(s"/api/subjects/${w.subject}/deposit")
          rate   <- setTerms(c, w.subject, terms(w, rates = """[{"from":"2026-03-06","rate":"12"}]"""))
          _      <- c.delete(s"/api/subjects/${w.subject}/deposit")
          weekly <- setTerms(c, w.subject, terms(w, term = """{"count":10,"unit":"Day"}""", autoRenew = true))
          again  <- setTerms(c, w.subject, terms(w))
        } yield assertTrue(
          moved.status == Status.Conflict,
          moved.str("error").contains("DepositRecordedPeriodsMoved"),
          moved.at("details", "dates").exists(_.toString == """["2026-04-06"]"""),
          kept.str("openedOn").contains("2026-03-06"),
          rate.status == Status.Ok,
          weekly.status == Status.Conflict,
          weekly.str("error").contains("DepositRecordedPeriodsMoved"),
          again.status == Status.Ok
        )
      },
      test("replacing terms keeps the deposit account they use after it was retired") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          w       <- world(c, funded = false)
          other   <- account(c, "Asset", "Новий", List(w.uah)).map(id)
          fresh   <- subject(c, "Свіжий", Some(other)).map(id)
          _       <- setTerms(c, w.subject, terms(w))
          _       <- c.post(s"/api/accounts/${w.deposit}/retire")
          _       <- c.post(s"/api/accounts/$other/retire")
          kept    <- setTerms(c, w.subject, terms(w, rates = """[{"from":"2026-03-06","rate":"13"}]"""))
          refused <- setTerms(c, fresh, terms(w))
        } yield assertTrue(
          kept.status == Status.Ok,
          refused.status == Status.Conflict,
          refused.str("error").contains("DepositAccountInvalid")
        )
      },
      test("the database refuses deposit terms in an asset the wallet has not enabled, whoever else enabled it") {
        for {
          _       <- on("2026-04-10")
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          w       <- world(c)
          theirs  <- world(x)
          usd     <- asset(c, "USD").map(id)
          other   <- globalAsset(9001, "EUR")
          _       <- x.post("/api/wallet-assets", s"""{"asset":"$other"}""")
          _       <- setTerms(c, w.subject, terms(w))
          app    = Map("app.wallet_id" -> cw)
          switch = (asset: String) => s"UPDATE deposit_terms SET asset_id = $asset WHERE subject_id = ${w.subject}"
          enabledElsewhere <- TestSql.refusal(app)(switch(other))
          custom           <- TestSql.refusal(app)(switch(theirs.uah))
          unknown          <- TestSql.refusal(app)(switch("12345"))
          fine             <- TestSql.refusal(app)(switch(usd))
        } yield assertTrue(
          enabledElsewhere.contains(TestSql.foreignKey("deposit_terms_wallet_id_asset_id_fkey")),
          custom.contains(TestSql.foreignKey("deposit_terms_wallet_id_asset_id_fkey")),
          unknown.contains(TestSql.foreignKey("deposit_terms_wallet_id_asset_id_fkey")),
          fine.isEmpty
        )
      },
      test("deposit tables are isolated per wallet and refuse cross-wallet references") {
        for {
          _       <- on("2026-04-10")
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          w       <- world(c)
          theirs  <- world(x)
          _       <- setTerms(c, w.subject, terms(w))
          _       <- setTerms(x, theirs.subject, terms(theirs))
          _       <- record(c, w.subject, """{"to":"2026-04-06"}""")
          _       <- record(x, theirs.subject, """{"to":"2026-04-06"}""")
          seen    <- ZIO.foreach(List("deposit_terms", "deposit_rates", "deposit_taxes", "deposit_accruals"))(t =>
            TestSql.asApp(Map("app.wallet_id" -> cw))(s"SELECT count(*) FROM $t").map(_.head.toInt).zip(TestSql.count(t))
          )
          income  <- TestSql.execute(s"UPDATE deposit_terms SET income_account_id = ${theirs.income} WHERE subject_id = ${w.subject}").either
          tax     <- TestSql.execute(s"UPDATE deposit_taxes SET tax_account_id = ${theirs.pdfo} WHERE subject_id = ${w.subject} AND idx = 0").either
          entryOf <- TestSql.strings(s"SELECT entry_id FROM deposit_accruals WHERE subject_id = ${theirs.subject}").map(_.head)
          accrual <- TestSql.execute(s"UPDATE deposit_accruals SET entry_id = $entryOf WHERE subject_id = ${w.subject}").either
          link    <- TestSql.execute(s"UPDATE subjects SET link_account_id = ${w.black} WHERE id = ${w.subject}").either
          dupe    <- TestSql.execute(s"UPDATE deposit_terms SET account_id = ${theirs.deposit} WHERE subject_id = ${w.subject}").either
        } yield assertTrue(
          seen.map(_._1) == List(1, 1, 2, 1),
          seen.map(_._2) == List(2, 2, 4, 2),
          income.isLeft,
          tax.isLeft,
          accrual.isLeft,
          link.isLeft,
          dupe.isLeft
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
