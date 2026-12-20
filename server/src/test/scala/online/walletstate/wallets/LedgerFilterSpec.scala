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

object LedgerFilterSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def ids(r: TestResponse): List[String] = objects(r.at("items")).flatMap(field(_, "id"))

  private def amounts(r: TestResponse, key: String): List[BigDecimal] = objects(r.at("items")).flatMap(field(_, key)).map(BigDecimal(_))

  private def enc(s: String): String = URLEncoder.encode(s, StandardCharsets.UTF_8)

  private def tagJson(pairs: List[String]): String =
    pairs.map(_.split("=", 2)).map(p => s"""{"key":${Json.Str(p(0)).toJson},"value":${Json.Str(p(1)).toJson}}""").mkString("[", ",", "]")

  private def query(params: (String, String)*): String = params.map((k, v) => s"$k=${enc(v)}").mkString("&")

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- c.createWallet(s"Гаманець $username")
    } yield c

  private final case class World(
      uah: String,
      usd: String,
      mono: String,
      monoUsd: String,
      privat: String,
      bank: String,
      electronics: String,
      groceries: String,
      salary: String,
      conversion: String,
      flat: String,
      cards: String,
      cardsUsd: String
  )

  private def folder(c: TestApp.Caller, kind: String, name: String, parent: Option[String] = None): Task[String] =
    c.post("/api/folders", s"""{"kind":"$kind","parent":${parent.fold("null")(p => s"\"$p\"")},"name":"$name"}""").map(id)

  private def account(c: TestApp.Caller, tpe: String, name: String, in: Option[String] = None, tags: List[String] = Nil): Task[String] =
    c.post(
      "/api/accounts",
      s"""{"type":"$tpe","folder":${in.fold("null")(f => s"\"$f\"")},"name":"$name","supportedAssets":[],"tags":${tagJson(tags)}}"""
    )
      .map(id)

  private def world(c: TestApp.Caller): Task[World] =
    for {
      uah      <- c.post("/api/assets", """{"type":"Fiat","ticker":"UAH","name":"UAH","identifiers":[]}""").map(id)
      usd      <- c.post("/api/assets", """{"type":"Fiat","ticker":"USD","name":"USD","identifiers":[]}""").map(id)
      cards    <- folder(c, "Accounts", "MonoBank")
      cardsUsd <- folder(c, "Accounts", "Валютні", Some(cards))
      mono     <- account(c, "Asset", "Mono Black", Some(cards))
      monoUsd  <- account(c, "Asset", "Mono USD", Some(cardsUsd))
      privat   <- account(c, "Asset", "Privat")
      bank     <- account(c, "Asset", "Bank")
      shopping <- folder(c, "Expense", "Покупки")
      elec     <- account(c, "Expense", "Електроніка", Some(shopping))
      groc     <- account(c, "Expense", "Продукти")
      sal      <- account(c, "Income", "Зарплата")
      flat     <- c.post("/api/subjects", """{"name":"Квартира","tags":[]}""").map(id)
      system   <- c.get("/api/accounts")
      sys = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield World(uah, usd, mono, monoUsd, privat, bank, elec, groc, sal, sys("Conversion"), flat, cards, cardsUsd)

  private final case class P(account: String, asset: String, amount: String, subject: Option[String] = None, tags: List[String] = Nil)

  private def entry(
      c: TestApp.Caller,
      postings: List[P],
      at: String = "2026-11-10T10:00:00Z",
      kind: Option[String] = None,
      description: Option[String] = None,
      tags: List[String] = Nil
  ) = {
    val ps = postings
      .map(p =>
        s"""{"account":"${p.account}","asset":"${p.asset}","amount":"${p.amount}","subject":${p.subject.fold("null")(s =>
            s"\"$s\""
          )},"tags":${tagJson(
            p.tags
          )}}"""
      )
      .mkString(",")
    val k = kind.fold("")(k => s""","kind":"$k"""")
    val d = description.fold("")(d => s""","description":"$d"""")
    c.post("/api/entries", s"""{"datetime":"$at","tags":${tagJson(tags)}$k$d,"postings":[$ps]}""")
  }

  private def purchase(
      c: TestApp.Caller,
      from: String,
      category: String,
      asset: String,
      amount: String,
      at: String = "2026-11-10T10:00:00Z",
      desc: Option[String] = None
  ) =
    entry(c, List(P(from, asset, s"-$amount"), P(category, asset, amount)), at, Some("Spending"), desc)

  private val Dec5 = Instant.parse("2026-12-05T08:00:00Z")

  def spec =
    (suite("Ledger filter")(
      suite("parameters")(
        test("invalid parameters are reported together") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            r      <- c.get("/api/entries?period=this-month&from=2026-11-01&amountMin=-5")
            reg    <- c.get("/api/accounts/1/postings?period=nope&limit=0")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r) == List("from", "amountMin"),
            violated(reg).toSet == Set("period", "limit")
          )
        },
        test("dates beyond a four-digit year are a validation error, not a failure") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            far    <- c.get("/api/entries?to=%2B999999999-12-31")
            big    <- c.get("/api/entries?from=%2B300000-01-01")
            reg    <- c.get("/api/accounts/1/postings?to=%2B999999999-12-31")
          } yield assertTrue(
            far.status == Status.BadRequest,
            far.str("error").contains("ValidationFailed"),
            violated(far) == List("to"),
            big.status == Status.BadRequest,
            violated(big) == List("from"),
            reg.status == Status.BadRequest,
            violated(reg) == List("to")
          )
        },
        test("repeated parameters are read as lists and limits apply") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            a      <- purchase(c, w.mono, w.electronics, w.uah, "100")
            b      <- purchase(c, w.privat, w.groceries, w.uah, "50")
            _      <- purchase(c, w.bank, w.groceries, w.uah, "70")
            both   <- c.get(s"/api/entries?account=${w.mono}&account=${w.privat}")
            tooMany = (1 to 51).map(n => s"account=$n").mkString("&")
            many <- c.get(s"/api/entries?$tooMany")
            tags = (1 to 21).map(n => s"tag=k$n").mkString("&")
            manyTags <- c.get(s"/api/entries?$tags")
          } yield assertTrue(
            both.status == Status.Ok,
            ids(both).toSet == Set(id(a), id(b)),
            violated(many) == List("account"),
            violated(manyTags) == List("tag")
          )
        },
        test("an account of another wallet matches nothing") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            x      <- member(routes, "bob")
            w      <- world(c)
            theirs <- world(x)
            _      <- purchase(c, w.mono, w.electronics, w.uah, "100")
            _      <- purchase(x, theirs.mono, theirs.electronics, theirs.uah, "100")
            alien  <- c.get(s"/api/entries?account=${theirs.mono}")
            nobody <- c.get("/api/entries?account=1&subject=2&asset=3&category=4&folder=5")
            all    <- c.get("/api/entries")
          } yield assertTrue(alien.status == Status.Ok, ids(alien).isEmpty, nobody.status == Status.Ok, ids(nobody).isEmpty, ids(all).size == 1)
        }
      ),
      suite("matching")(
        test("account and category are met by different postings") {
          for {
            routes   <- TestApp.routes()
            c        <- member(routes, "alice")
            w        <- world(c)
            a        <- purchase(c, w.mono, w.electronics, w.uah, "32000")
            _        <- purchase(c, w.privat, w.electronics, w.uah, "5000")
            _        <- purchase(c, w.mono, w.groceries, w.uah, "800")
            r        <- c.get(s"/api/entries?account=${w.mono}&category=${w.electronics}")
            reversed <- c.get(s"/api/entries?account=${w.electronics}&category=${w.mono}")
          } yield assertTrue(ids(r) == List(id(a)), ids(reversed) == List(id(a)))
        },
        test("values of one dimension combine with OR") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            lviv   <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.groceries, w.uah, "1")), tags = List("trip=lviv"))
            odesa  <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.groceries, w.uah, "1", tags = List("trip=odesa"))))
            _      <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.groceries, w.uah, "1")), tags = List("trip=kyiv"))
            r      <- c.get(s"/api/entries?tag=${enc("trip=lviv")}&tag=${enc("trip=odesa")}")
            key    <- c.get("/api/entries?tag=trip")
            mixed  <- c.get(s"/api/entries?tag=${enc("trip=lviv")}&tag=other")
            and    <- c.get(s"/api/entries?tag=${enc("trip=lviv")}&account=${w.privat}")
          } yield assertTrue(ids(r).toSet == Set(id(lviv), id(odesa)), ids(key).size == 3, ids(mixed) == List(id(lviv)), ids(and).isEmpty)
        },
        test("amount is checked on a posting in the selected asset") {
          for {
            routes   <- TestApp.routes()
            c        <- member(routes, "alice")
            w        <- world(c)
            exchange <- entry(
              c,
              List(
                P(w.bank, w.uah, "-41000"),
                P(w.conversion, w.uah, "41000"),
                P(w.conversion, w.usd, "-1000"),
                P(w.bank, w.usd, "1000")
              ),
              kind = Some("Exchange")
            )
            usdOver  <- c.get(s"/api/entries?asset=${w.usd}&amountMin=10000")
            over     <- c.get("/api/entries?amountMin=10000")
            usdUnder <- c.get(s"/api/entries?asset=${w.usd}&amountMin=1000&amountMax=1000")
            uahOver  <- c.get(s"/api/entries?asset=${w.uah}&amountMin=40000&amountMax=41000")
          } yield assertTrue(
            ids(usdOver).isEmpty,
            ids(over) == List(id(exchange)),
            ids(usdUnder) == List(id(exchange)),
            ids(uahOver) == List(id(exchange))
          )
        },
        test("amount is absolute and its bounds are inclusive") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            small  <- purchase(c, w.mono, w.groceries, w.uah, "99.99")
            exact  <- purchase(c, w.mono, w.groceries, w.uah, "100")
            big    <- purchase(c, w.mono, w.groceries, w.uah, "1000")
            pay    <- entry(c, List(P(w.salary, w.uah, "-100"), P(w.mono, w.uah, "100")), kind = Some("Income"))
            from   <- c.get("/api/entries?amountMin=100")
            to     <- c.get("/api/entries?amountMax=100")
            span   <- c.get("/api/entries?amountMin=100&amountMax=100")
            none   <- c.get("/api/entries?amountMin=1000.01")
          } yield assertTrue(
            ids(from).toSet == Set(id(exact), id(big), id(pay)),
            ids(to).toSet == Set(id(small), id(exact), id(pay)),
            ids(span).toSet == Set(id(exact), id(pay)),
            ids(none).isEmpty
          )
        },
        test("search ignores case and treats % and _ literally") {
          for {
            routes  <- TestApp.routes()
            c       <- member(routes, "alice")
            w       <- world(c)
            silpo   <- purchase(c, w.mono, w.groceries, w.uah, "10", desc = Some("Сільпо, Велика Васильківська"))
            pct     <- purchase(c, w.mono, w.groceries, w.uah, "10", desc = Some("Знижка 100% на все"))
            under   <- purchase(c, w.mono, w.groceries, w.uah, "10", desc = Some("my_account"))
            _       <- purchase(c, w.mono, w.groceries, w.uah, "10", desc = Some("myXaccount"))
            _       <- purchase(c, w.mono, w.groceries, w.uah, "10")
            lower   <- c.get(s"/api/entries?q=${enc("сільпо")}")
            upper   <- c.get(s"/api/entries?q=${enc("  ВЕЛИКА ")}")
            percent <- c.get(s"/api/entries?q=${enc("100%")}")
            any     <- c.get(s"/api/entries?q=${enc("%")}")
            low     <- c.get(s"/api/entries?q=${enc("y_a")}")
            slash   <- c.get(s"/api/entries?q=${enc("\\")}")
          } yield assertTrue(
            ids(lower) == List(id(silpo)),
            ids(upper) == List(id(silpo)),
            ids(percent) == List(id(pct)),
            ids(any) == List(id(pct)),
            ids(low) == List(id(under)),
            ids(slash).isEmpty
          )
        },
        test("kinds, with an entry without a kind counted as Other") {
          for {
            routes   <- TestApp.routes()
            c        <- member(routes, "alice")
            w        <- world(c)
            spend    <- purchase(c, w.mono, w.groceries, w.uah, "10")
            income   <- entry(c, List(P(w.salary, w.uah, "-5"), P(w.mono, w.uah, "5")), kind = Some("Income"))
            plain    <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.privat, w.uah, "1")))
            other    <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.privat, w.uah, "1")), kind = Some("Other"))
            two      <- c.get("/api/entries?kind=Spending&kind=Income")
            others   <- c.get("/api/entries?kind=Other")
            transfer <- c.get("/api/entries?kind=Transfer")
          } yield assertTrue(
            ids(two).toSet == Set(id(spend), id(income)),
            ids(others).toSet == Set(id(plain), id(other)),
            ids(transfer).isEmpty
          )
        },
        test("subjects, assets and posting tags") {
          for {
            routes    <- TestApp.routes()
            c         <- member(routes, "alice")
            w         <- world(c)
            rent      <- entry(c, List(P(w.mono, w.uah, "-1", Some(w.flat)), P(w.groceries, w.uah, "1")))
            dollar    <- entry(c, List(P(w.monoUsd, w.usd, "-1"), P(w.groceries, w.usd, "1", tags = List("bank=mono"))))
            bySubject <- c.get(s"/api/entries?subject=${w.flat}")
            byAsset   <- c.get(s"/api/entries?asset=${w.usd}")
            both      <- c.get(s"/api/entries?asset=${w.usd}&asset=${w.uah}")
            byTag     <- c.get(s"/api/entries?tag=${enc("bank=mono")}")
          } yield assertTrue(
            ids(bySubject) == List(id(rent)),
            ids(byAsset) == List(id(dollar)),
            ids(both).toSet == Set(id(rent), id(dollar)),
            ids(byTag) == List(id(dollar))
          )
        },
        test("tag keys and values holding operator and JSON characters match literally") {
          val key   = "a?|b@>c"
          val value = "say \"hi\" \\ ok"
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            whole  <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.groceries, w.uah, "1")), tags = List(s"$key=$value"))
            posted <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.groceries, w.uah, "1", tags = List(s"$key=other"))))
            _      <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.groceries, w.uah, "1")), tags = List("a=b"))
            byPair <- c.get(s"/api/entries?tag=${enc(s"$key=$value")}")
            byKey  <- c.get(s"/api/entries?tag=${enc(key)}")
            either <- c.get(s"/api/entries?tag=${enc(s"$key=other")}&tag=${enc(s"$key=$value")}")
            absent <- c.get(s"/api/entries?tag=${enc("a?=b")}&tag=${enc("a|b")}")
          } yield assertTrue(
            ids(byPair) == List(id(whole)),
            ids(byKey).toSet == Set(id(whole), id(posted)),
            ids(either).toSet == Set(id(whole), id(posted)),
            ids(absent).isEmpty
          )
        },
        test("every set dimension must be met") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            hit    <- purchase(c, w.mono, w.electronics, w.uah, "500", at = "2026-11-10T10:00:00Z", desc = Some("Навушники"))
            _      <- purchase(c, w.mono, w.electronics, w.uah, "500", at = "2026-10-10T10:00:00Z", desc = Some("Навушники"))
            _      <- purchase(c, w.mono, w.electronics, w.uah, "50", at = "2026-11-10T10:00:00Z", desc = Some("Навушники"))
            _      <- purchase(c, w.mono, w.electronics, w.uah, "500", at = "2026-11-10T10:00:00Z", desc = Some("Кабель"))
            r      <- c.get(
              "/api/entries?" + query(
                "q"         -> "навуш",
                "from"      -> "2026-11-01",
                "to"        -> "2026-11-30",
                "kind"      -> "Spending",
                "account"   -> w.mono,
                "category"  -> w.electronics,
                "asset"     -> w.uah,
                "amountMin" -> "100"
              )
            )
          } yield assertTrue(ids(r) == List(id(hit)))
        }
      ),
      suite("periods")(
        test("this month in Kyiv") {
          for {
            _      <- TestClock.setTime(Dec5)
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            before <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-11-30T21:30:00Z")
            first  <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-11-30T22:00:00Z")
            today  <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-12-05T07:00:00Z")
            r      <- c.get("/api/entries?period=this-month")
            last   <- c.get("/api/entries?period=last-month")
            day    <- c.get("/api/entries?period=today")
          } yield assertTrue(
            ids(r).toSet == Set(id(first), id(today)),
            ids(last) == List(id(before)),
            ids(day) == List(id(today))
          )
        },
        test("the last 12 months start on the first day of the month 11 months back") {
          for {
            _      <- TestClock.setTime(Dec5)
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            before <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2025-12-31T21:30:00Z")
            first  <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2025-12-31T22:00:00Z")
            today  <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-12-05T07:00:00Z")
            r      <- c.get("/api/entries?period=last-12-months")
          } yield assertTrue(ids(r).toSet == Set(id(first), id(today)), !ids(r).contains(id(before)))
        },
        test("an entry later today is within today, and tomorrow is not") {
          for {
            _        <- TestClock.setTime(Dec5)
            routes   <- TestApp.routes()
            c        <- member(routes, "alice")
            w        <- world(c)
            _        <- TestClock.setTime(Dec5)
            evening  <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-12-05T21:59:00Z")
            tomorrow <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-12-05T22:00:00Z")
            r        <- c.get("/api/entries?period=today")
            week     <- c.get("/api/entries?period=this-week")
            all      <- c.get("/api/entries?from=2026-12-05")
          } yield assertTrue(ids(r) == List(id(evening)), ids(week) == List(id(evening)), ids(all).toSet == Set(id(evening), id(tomorrow)))
        },
        test("days follow the wallet's zone, and a change of the zone moves them") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            late   <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-01-31T22:30:00Z")
            kyiv   <- c.get("/api/entries?from=2026-02-01")
            _      <- c.setZone("Etc/UTC")
            utc    <- c.get("/api/entries?from=2026-02-01")
            utcDay <- c.get("/api/entries?to=2026-01-31")
            reg    <- c.get(s"/api/accounts/${w.mono}/postings?from=2026-02-01")
            _      <- c.setZone("Europe/Kyiv")
            back   <- c.get("/api/entries?from=2026-02-01")
          } yield assertTrue(
            ids(kyiv) == List(id(late)),
            ids(utc).isEmpty,
            ids(utcDay) == List(id(late)),
            objects(reg.at("items")).isEmpty,
            ids(back) == List(id(late))
          )
        },
        test("an open-ended range and a closed one") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            old    <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2025-12-31T21:59:00Z")
            jan    <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2025-12-31T22:00:00Z")
            jul    <- purchase(c, w.mono, w.groceries, w.uah, "1", at = "2026-07-01T10:00:00Z")
            from   <- c.get("/api/entries?from=2026-01-01")
            to     <- c.get("/api/entries?to=2025-12-31")
            range  <- c.get("/api/entries?from=2026-07-01&to=2026-07-01")
          } yield assertTrue(ids(from).toSet == Set(id(jan), id(jul)), ids(to) == List(id(old)), ids(range) == List(id(jul)))
        }
      ),
      suite("folders")(
        test("a folder of cards with a sub-folder, and a category") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            black  <- purchase(c, w.mono, w.electronics, w.uah, "100")
            usd    <- purchase(c, w.monoUsd, w.electronics, w.usd, "5")
            _      <- purchase(c, w.privat, w.electronics, w.uah, "100")
            _      <- purchase(c, w.mono, w.groceries, w.uah, "100")
            cards  <- c.get(s"/api/entries?folder=${w.cards}&category=${w.electronics}")
            sub    <- c.get(s"/api/entries?folder=${w.cardsUsd}")
            one    <- c.get(s"/api/entries?folder=${w.cardsUsd}&account=${w.privat}")
          } yield assertTrue(ids(cards).toSet == Set(id(black), id(usd)), ids(sub) == List(id(usd)), ids(one).size == 2)
        },
        test("an account added to the folder later is matched by the same filter") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            black  <- purchase(c, w.mono, w.groceries, w.uah, "1")
            white  <- purchase(c, w.privat, w.groceries, w.uah, "1")
            before <- c.get(s"/api/entries?folder=${w.cards}")
            _      <- c.post(s"/api/accounts/${w.privat}/move", s"""{"folder":"${w.cards}","index":0}""")
            after  <- c.get(s"/api/entries?folder=${w.cards}")
          } yield assertTrue(ids(before) == List(id(black)), ids(after).toSet == Set(id(black), id(white)))
        },
        test("folders of categories, assets and subjects") {
          for {
            routes     <- TestApp.routes()
            c          <- member(routes, "alice")
            w          <- world(c)
            shopping   <- c.get("/api/folders?kind=Expense").map(r => objects(Some(r.json)).flatMap(field(_, "id")).head)
            assets     <- folder(c, "Assets", "Валюта")
            people     <- folder(c, "Subjects", "Житло")
            _          <- c.put(s"/api/wallet-assets/${w.usd}", s"""{"folder":"$assets","displayName":null,"icon":null}""")
            home       <- c.post("/api/subjects", s"""{"folder":"$people","name":"Будинок","tags":[]}""").map(id)
            elec       <- purchase(c, w.mono, w.electronics, w.uah, "1")
            dollar     <- entry(c, List(P(w.monoUsd, w.usd, "-1"), P(w.groceries, w.usd, "1")))
            house      <- entry(c, List(P(w.mono, w.uah, "-1", Some(home)), P(w.groceries, w.uah, "1")))
            byCategory <- c.get(s"/api/entries?folder=$shopping")
            byAsset    <- c.get(s"/api/entries?folder=$assets")
            bySubject  <- c.get(s"/api/entries?folder=$people")
            noSubject  <- c.get(s"/api/entries?subject=${w.flat}&folder=$people")
          } yield assertTrue(
            ids(byCategory) == List(id(elec)),
            ids(byAsset) == List(id(dollar)),
            ids(bySubject) == List(id(house)),
            ids(noSubject) == List(id(house))
          )
        },
        test("an empty folder, an unknown folder and a folder of another wallet match nothing") {
          for {
            routes  <- TestApp.routes()
            c       <- member(routes, "alice")
            x       <- member(routes, "bob")
            w       <- world(c)
            theirs  <- world(x)
            empty   <- folder(c, "Accounts", "Порожня")
            _       <- purchase(c, w.mono, w.groceries, w.uah, "1")
            _       <- purchase(x, theirs.mono, theirs.groceries, theirs.uah, "1")
            none    <- c.get(s"/api/entries?folder=$empty")
            alien   <- c.get(s"/api/entries?folder=${theirs.cards}")
            gone    <- c.get("/api/entries?folder=7")
            mixed   <- c.get(s"/api/entries?folder=7&folder=${w.cards}")
            withAcc <- c.get(s"/api/entries?account=${w.mono}&folder=7")
            deleted <- folder(c, "Accounts", "Тимчасова")
            _       <- c.delete(s"/api/folders/$deleted")
            twoOne  <- c.get(s"/api/entries?folder=${w.cards}&folder=$deleted")
            reg     <- c.get(s"/api/accounts/${w.mono}/postings?folder=$empty")
          } yield assertTrue(
            ids(none).isEmpty,
            ids(alien).isEmpty,
            ids(gone).isEmpty,
            ids(mixed).isEmpty,
            ids(withAcc).isEmpty,
            ids(twoOne).isEmpty,
            reg.status == Status.Ok,
            ids(reg).isEmpty
          )
        }
      ),
      suite("pages")(
        test("filtered pages hold the matching entries newest first, each exactly once") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            base = Instant.parse("2026-03-01T00:00:00Z")
            made <- ZIO.foreach((0 until 90).toList) { n =>
              val at = base.plusSeconds(60L * n).toString
              if (n % 3 == 0) purchase(c, w.mono, w.electronics, w.uah, "10", at)
              else purchase(c, w.privat, w.groceries, w.uah, "10", at)
            }
            matching = made.zipWithIndex.collect { case (r, n) if n % 3 == 0 => id(r) }.reverse
            pages <- ZIO.iterate((List.empty[TestResponse], Option("")))(_._2.isDefined) { (seen, cursor) =>
              val more = cursor.filter(_.nonEmpty).fold("")(k => s"&cursor=${enc(k)}")
              c.get(s"/api/entries?account=${w.mono}&category=${w.electronics}&limit=12$more").map(r => (seen :+ r, r.str("next")))
            }
            back <- c.get(s"/api/entries?account=${w.mono}&category=${w.electronics}&limit=12&cursor=${enc(pages._1.last.str("prev").get)}")
          } yield assertTrue(pages._1.flatMap(ids) == matching, matching.size == 30, ids(back) == ids(pages._1(pages._1.size - 2)))
        }
      ),
      suite("register")(
        test("the register of Mono Black filtered by category") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.salary, w.uah, "-5000"), P(w.mono, w.uah, "5000")), at = "2026-11-01T10:00:00Z", kind = Some("Income"))
            _      <- purchase(c, w.mono, w.electronics, w.uah, "32", at = "2026-11-02T10:00:00Z")
            _      <- purchase(c, w.mono, w.groceries, w.uah, "800", at = "2026-11-03T10:00:00Z")
            _      <- purchase(c, w.mono, w.electronics, w.uah, "8", at = "2026-11-04T10:00:00Z")
            r      <- c.get(s"/api/accounts/${w.mono}/postings?category=${w.electronics}")
            all    <- c.get(s"/api/accounts/${w.mono}/postings")
          } yield assertTrue(
            amounts(r, "amount") == List(BigDecimal(-8), BigDecimal(-32)),
            amounts(r, "balance") == List(BigDecimal(4160), BigDecimal(4968)),
            amounts(all, "balance") == List(BigDecimal(4160), BigDecimal(4168), BigDecimal(4968), BigDecimal(5000))
          )
        },
        test("the register filtered by asset shows only that asset's rows") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.salary, w.uah, "-100000"), P(w.bank, w.uah, "100000")), at = "2026-11-01T10:00:00Z")
            ex     <- entry(
              c,
              List(P(w.bank, w.uah, "-41000"), P(w.conversion, w.uah, "41000"), P(w.conversion, w.usd, "-1000"), P(w.bank, w.usd, "1000")),
              at = "2026-11-02T10:00:00Z",
              kind = Some("Exchange")
            )
            usd    <- c.get(s"/api/accounts/${w.bank}/postings?asset=${w.usd}")
            uah    <- c.get(s"/api/accounts/${w.bank}/postings?asset=${w.uah}")
            both   <- c.get(s"/api/accounts/${w.bank}/postings?asset=${w.uah}&asset=${w.usd}")
            big    <- c.get(s"/api/accounts/${w.bank}/postings?amountMin=2000")
            small  <- c.get(s"/api/accounts/${w.bank}/postings?amountMax=2000")
            usdBig <- c.get(s"/api/accounts/${w.bank}/postings?asset=${w.usd}&amountMin=2000")
          } yield assertTrue(
            amounts(usd, "amount") == List(BigDecimal(1000)),
            objects(usd.at("items")).flatMap(field(_, "entry")) == List(id(ex)),
            amounts(uah, "amount") == List(BigDecimal(-41000), BigDecimal(100000)),
            amounts(both, "amount").size == 3,
            amounts(big, "amount") == List(BigDecimal(-41000), BigDecimal(100000)),
            amounts(small, "amount") == List(BigDecimal(1000)),
            ids(usdBig).isEmpty
          )
        },
        test("the register shows both rows of an entry that matches by its other posting") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            w      <- world(c)
            _      <- entry(c, List(P(w.mono, w.uah, "-1"), P(w.mono, w.uah, "-2"), P(w.electronics, w.uah, "3")), kind = Some("Spending"))
            r      <- c.get(s"/api/accounts/${w.mono}/postings?category=${w.electronics}")
            none   <- c.get(s"/api/accounts/${w.mono}/postings?category=${w.groceries}")
            paged  <- c.get(s"/api/accounts/${w.mono}/postings?category=${w.electronics}&limit=1")
          } yield assertTrue(amounts(r, "amount").size == 2, ids(none).isEmpty, amounts(paged, "amount").size == 1, paged.str("next").isDefined)
        },
        test("the register of an unknown account is still an error under a filter") {
          for {
            routes <- TestApp.routes()
            c      <- member(routes, "alice")
            r      <- c.get("/api/accounts/1/postings?folder=2")
          } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("AccountNotFound"))
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
