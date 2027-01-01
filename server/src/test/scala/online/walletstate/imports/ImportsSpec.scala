package online.walletstate.imports

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.ApiFixtures.{field, id, member, objects, violated}
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import online.walletstate.imports.ImportsFixtures.*
import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json
import zio.test.*

object ImportsSpec extends ZIOSpecDefault {

  def spec =
    (suite("Imports lookups and mappers")(
      test("member creates an MCC lookup, entries keep their order") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          r      <- createLookup(c, "MCC", "Account", List(range("5411", "5411", w.groceries), range("5811", "5814", w.restaurants)))
          read   <- c.get(s"/api/imports/lookups/${id(r)}")
        } yield assertTrue(
          r.status == Status.Created,
          r.str("name").contains("MCC"),
          r.str("target").contains("Account"),
          objects(r.at("entries")).map(e => e.get("target").collect { case Json.Str(s) => s }.get) == List(w.groceries, w.restaurants),
          objects(r.at("entries")).map(_.get("match").collect { case m: Json.Obj => field(m, "kind").get }) == List(Some("Range"), Some("Range")),
          read.status == Status.Ok,
          read.json == r.json
        )
      },
      test("lookups are listed by name, updated, and deleted") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          b      <- createLookup(c, "banks", "Account", List(exact("abc", w.mono)))
          a      <- createLookup(c, "Alpha", "Account", Nil, Some(w.groceries))
          list   <- c.get("/api/imports/lookups")
          up  <- c.put(s"/api/imports/lookups/${id(b)}", updateBody("Banks", List(keyword("mono", w.mono), exact("abc", w.mono)), Some(w.groceries)))
          del <- c.delete(s"/api/imports/lookups/${id(a)}")
          after <- c.get("/api/imports/lookups")
          gone  <- c.get(s"/api/imports/lookups/${id(a)}")
        } yield assertTrue(
          objects(Some(list.json)).flatMap(field(_, "name")) == List("Alpha", "banks"),
          up.status == Status.Ok,
          up.str("name").contains("Banks"),
          up.str("target").contains("Account"),
          up.str("default").contains(w.groceries),
          objects(up.at("entries")).size == 2,
          del.status == Status.NoContent,
          objects(Some(after.json)).flatMap(field(_, "name")) == List("Banks"),
          gone.status == Status.NotFound,
          gone.str("error").contains("LookupNotFound")
        )
      },
      test("name taken, case-insensitively, on create and update") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          _      <- createLookup(c, "Mono cards", "Account", List(exact("abc", w.mono)))
          other  <- createLookup(c, "Other", "Account", Nil)
          taken  <- createLookup(c, "mono CARDS", "Account", Nil)
          rename <- c.put(s"/api/imports/lookups/${id(other)}", updateBody("MONO cards", Nil))
        } yield assertTrue(
          taken.status == Status.Conflict,
          taken.str("error").contains("LookupNameTaken"),
          rename.status == Status.Conflict,
          rename.str("error").contains("LookupNameTaken")
        )
      },
      test("an entry names an account of another wallet, a system account or a retired one") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          theirs <- world(x)
          alien  <- createLookup(c, "Alien", "Account", List(exact("a", theirs.groceries)))
          system <- createLookup(c, "System", "Account", List(exact("a", w.unsorted)))
          _      <- c.post(s"/api/accounts/${w.restaurants}/retire")
          retire <- createLookup(c, "Retired", "Account", Nil, Some(w.restaurants))
          count  <- TestSql.count("import_lookups")
        } yield assertTrue(
          alien.status == Status.NotFound,
          alien.str("error").contains("LookupAccountNotFound"),
          alien.at("details", "account").contains(Json.Str(theirs.groceries)),
          system.str("error").contains("LookupAccountNotFound"),
          retire.str("error").contains("LookupAccountNotFound"),
          count == 0
        )
      },
      test("an asset lookup needs enabled assets") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          eur    <- c.post("/api/assets", """{"type":"Fiat","ticker":"EUR","name":"EUR","identifiers":[]}""").map(id)
          _      <- c.post(s"/api/wallet-assets/$eur/disable")
          off    <- createLookup(c, "Currencies", "Asset", List(exact("978", eur)))
          ok     <- createLookup(c, "Currencies", "Asset", List(exact("980", w.uah)))
        } yield assertTrue(
          off.status == Status.Conflict,
          off.str("error").contains("LookupAssetNotEnabled"),
          off.at("details", "asset").contains(Json.Str(eur)),
          ok.status == Status.Created
        )
      },
      test("invalid fields are reported together with their paths") {
        for {
          routes    <- TestApp.routes()
          (c, _)    <- member(routes, "alice")
          w         <- world(c)
          backwards <- createLookup(c, "MCC", "Account", List(range("5814", "5811", w.groceries)))
          many      <- createLookup(
            c,
            " ",
            "Nonsense",
            List(exact(" ", w.groceries), keyword("Dup", w.groceries), keyword("dup", w.mono), range("a", "1", w.mono))
          )
        } yield assertTrue(
          backwards.status == Status.BadRequest,
          backwards.str("error").contains("ValidationFailed"),
          violated(backwards) == List("entries[0].match"),
          violated(many).toSet == Set("name", "target", "entries[0].match.text", "entries[2].match", "entries[3].match.from")
        )
      },
      test("the 101st lookup is refused") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          _      <- ZIO.foreachDiscard(1 to 100)(n => createLookup(c, s"L$n", "Account", Nil))
          last   <- createLookup(c, "L101", "Account", Nil)
        } yield assertTrue(last.status == Status.Conflict, last.str("error").contains("LookupLimitReached"), last.at("details", "limit").isDefined)
      },
      test("a lookup of another wallet is not found") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          mine   <- createLookup(c, "MCC", "Account", List(exact("a", w.groceries)))
          get    <- x.get(s"/api/imports/lookups/${id(mine)}")
          put    <- x.put(s"/api/imports/lookups/${id(mine)}", updateBody("X", Nil))
          del    <- x.delete(s"/api/imports/lookups/${id(mine)}")
          list   <- x.get("/api/imports/lookups")
        } yield assertTrue(
          List(get, put, del).forall(r => r.status == Status.NotFound && r.str("error").contains("LookupNotFound")),
          list.json == Json.Arr()
        )
      },
      test("member saves a Monobank webhook mapper and reads it back") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          r      <- c.post("/api/imports/mappers", monoMapper(l, w))
          get    <- c.get(s"/api/imports/mappers/${id(r)}")
          list   <- c.get("/api/imports/mappers")
        } yield assertTrue(
          r.status == Status.Created,
          r.str("name").contains("Monobank"),
          r.str("format").contains("Json"),
          r.at("extract", "itemsPath").contains(Json.Str("data.statementItem")),
          objects(r.at("extract", "fields")).size == 8,
          r.at("bindings", "amount").contains(Json.Str("amount")),
          get.json == r.json,
          objects(Some(list.json)).flatMap(field(_, "name")) == List("Monobank")
        )
      },
      test("a binding names an unknown field, a mistyped one or a missing source") {
        for {
          routes    <- TestApp.routes()
          (c, _)    <- member(routes, "alice")
          w         <- world(c)
          l         <- lookups(c, w)
          unknown   <- c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(l, w, amount = "sum"))))
          mistyped  <- c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(l, w, amount = "description"))))
          noAccount <- c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(l, w, account = Some("{}")))))
        } yield assertTrue(
          unknown.status == Status.BadRequest,
          unknown.str("error").contains("ValidationFailed"),
          violated(unknown) == List("bindings.amount"),
          violated(mistyped) == List("bindings.amount"),
          violated(noAccount) == List("bindings.account")
        )
      },
      test("an extract that does not fit the format, a bad pattern and duplicated names are invalid") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          csv    <- c.post("/api/imports/mappers", monoMapper(l, w).replace(""""format":"Json"""", """"format":"Csv""""))
          bad = monoMapper(l, w)
            .replace(
              fieldJson("time", "time", "DateTime", format = Some("EpochSeconds")),
              fieldJson("time", "time", "DateTime", format = Some("qqqq-bad"))
            )
            .replace(fieldJson("fee", "commissionRate", "Number", scale = 2), fieldJson("id", "commissionRate", "Number", scale = 2))
          pattern <- c.post("/api/imports/mappers", bad)
        } yield assertTrue(
          csv.status == Status.BadRequest,
          violated(csv).toSet == Set("extract.delimiter", "extract.header", "extract.skipRows", "extract.itemsPath"),
          violated(pattern).toSet == Set("extract.fields[2].transform.format", "extract.fields[7].name", "bindings.fees[0].field")
        )
      },
      test("the lookup of a binding has the wrong target, the fee category is not an expense") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          wrong  <- c.post(
            "/api/imports/mappers",
            monoMapper(l, w, bindings = Some(monoBindings(l, w, account = Some(s"""{"lookup":"${l.currencies}","field":"card"}"""))))
          )
          income <- c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(l, w, fee = Some(w.salary)))))
          fixed  <-
            c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(l, w, account = Some(s"""{"fixed":"${w.groceries}"}""")))))
          sys <- c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(l, w, fee = Some(w.unsorted)))))
          nothing = "123456"
          ghost <- c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(l, w).replace(l.mcc, nothing))))
        } yield assertTrue(
          wrong.status == Status.BadRequest,
          wrong.str("error").contains("MapperLookupWrongTarget"),
          wrong.at("details", "expected").contains(Json.Str("Account")),
          wrong.at("details", "lookup").contains(Json.Str(l.currencies)),
          income.status == Status.BadRequest,
          income.str("error").contains("MapperAccountWrongType"),
          income.at("details", "expected").contains(Json.Str("Expense")),
          fixed.str("error").contains("MapperAccountWrongType"),
          sys.status == Status.NotFound,
          sys.str("error").contains("MapperAccountNotFound"),
          ghost.status == Status.NotFound,
          ghost.str("error").contains("MapperLookupNotFound")
        )
      },
      test("a mapper cannot use another wallet's lookup or a disabled asset") {
        for {
          routes   <- TestApp.routes()
          (c, _)   <- member(routes, "alice")
          (x, _)   <- member(routes, "bob")
          w        <- world(c)
          theirs   <- world(x)
          l        <- lookups(c, w)
          alien    <- lookups(x, theirs)
          foreign  <- c.post("/api/imports/mappers", monoMapper(l, w, bindings = Some(monoBindings(alien, w))))
          eur      <- c.post("/api/assets", """{"type":"Fiat","ticker":"EUR","name":"EUR","identifiers":[]}""").map(id)
          _        <- c.post(s"/api/wallet-assets/$eur/disable")
          disabled <- c.post(
            "/api/imports/mappers",
            monoMapper(
              l,
              w,
              bindings =
                Some(monoBindings(l, w).replace(s""""asset":{"lookup":"${l.currencies}","field":"currency"}""", s""""asset":{"fixed":"$eur"}"""))
            )
          )
        } yield assertTrue(
          foreign.status == Status.NotFound,
          foreign.str("error").contains("MapperLookupNotFound"),
          disabled.status == Status.Conflict,
          disabled.str("error").contains("MapperAssetNotEnabled")
        )
      },
      test("name taken, the 51st mapper, and another wallet's mapper is not found") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          w      <- world(c)
          l      <- lookups(c, w)
          first  <- c.post("/api/imports/mappers", monoMapper(l, w, name = "Monobank"))
          taken  <- c.post("/api/imports/mappers", monoMapper(l, w, name = "MONOBANK"))
          _      <- ZIO.foreachDiscard(2 to 50)(n => c.post("/api/imports/mappers", monoMapper(l, w, name = s"M$n")))
          last   <- c.post("/api/imports/mappers", monoMapper(l, w, name = "M51"))
          get    <- x.get(s"/api/imports/mappers/${id(first)}")
          put    <- x.put(s"/api/imports/mappers/${id(first)}", monoMapper(l, w))
          del    <- x.delete(s"/api/imports/mappers/${id(first)}")
          list   <- x.get("/api/imports/mappers")
        } yield assertTrue(
          taken.status == Status.Conflict,
          taken.str("error").contains("MapperNameTaken"),
          last.status == Status.Conflict,
          last.str("error").contains("MapperLimitReached"),
          List(get, put, del).forall(r => r.status == Status.NotFound && r.str("error").contains("MapperNotFound")),
          list.json == Json.Arr()
        )
      },
      test("a lookup used by a mapper cannot be deleted until the mapper stops using it") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          m      <- c.post("/api/imports/mappers", monoMapper(l, w))
          busy   <- c.delete(s"/api/imports/lookups/${l.mcc}")
          still  <- c.get(s"/api/imports/lookups/${l.mcc}")
          // the mapper drops its counterpart: the reference rows follow the save
          free <- c.put(
            s"/api/imports/mappers/${id(m)}",
            monoMapper(
              l,
              w,
              bindings = Some(monoBindings(l, w).replace(s""""counterpart":{"lookup":"${l.mcc}","fields":["mcc","description"]},""", ""))
            )
          )
          del  <- c.delete(s"/api/imports/lookups/${l.mcc}")
          held <- c.delete(s"/api/imports/lookups/${l.cards}")
          dm   <- c.delete(s"/api/imports/mappers/${id(m)}")
          refs <- TestSql.count("import_mapper_lookups")
          del2 <- c.delete(s"/api/imports/lookups/${l.cards}")
        } yield assertTrue(
          busy.status == Status.Conflict,
          busy.str("error").contains("LookupInUse"),
          busy.at("details", "lookup").contains(Json.Str(l.mcc)),
          busy.at("details", "mappers").contains(Json.Arr(Json.Str(id(m)))),
          still.status == Status.Ok,
          free.status == Status.Ok,
          del.status == Status.NoContent,
          held.str("error").contains("LookupInUse"),
          dm.status == Status.NoContent,
          refs == 0,
          del2.status == Status.NoContent
        )
      },
      test("a mapper can change its format on update") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          m      <- c.post("/api/imports/mappers", monoMapper(l, w))
          csv = s"""{"name":"Monobank CSV","format":"Csv","extract":{"delimiter":"Semicolon","header":true,"skipRows":0,"fields":[${fieldJson(
              "card",
              "Картка",
              "Text"
            )},${fieldJson("id", "Id", "Text")},${fieldJson("time", "Час", "DateTime", format = Some("Iso"))},${fieldJson(
              "amount",
              "Сума",
              "Number",
              comma = true
            )}]},"bindings":{"account":{"lookup":"${l.cards}","field":"card"},"amount":"amount","datetime":"time","fees":[],"tags":[]}}"""
          up <- c.put(s"/api/imports/mappers/${id(m)}", csv)
        } yield assertTrue(
          up.status == Status.Ok,
          up.str("format").contains("Csv"),
          up.str("name").contains("Monobank CSV"),
          up.at("extract", "delimiter").contains(Json.Str("Semicolon")),
          up.at("extract", "itemsPath").forall(_ == Json.Null)
        )
      },
      test("preview maps a statement of three items and leaves the ledger untouched") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          sample = webhook(item(1), item(2, amount = -50000, mcc = 4829, description = "Переказ на картку"), item(3, amount = -100000, fee = 500))
          r <- c.post("/api/imports/mappers/preview", previewBody(monoMapper(l, w), sample))
          rows = rowsOf(r)
          entries <- TestSql.count("entries")
          saved   <- TestSql.count("import_mappers")
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("total").contains(Json.Num(3)),
          rows.size == 3,
          outcomeOf(rows(0)).get("kind").contains(Json.Str("Drafted")),
          draftLines(rows(0)) == List(s"${w.mono} ${w.uah} -810.74", s"${w.groceries} ${w.uah} 810.74"),
          draftLines(rows(1)) == List(s"${w.mono} ${w.uah} -500", s"${w.unsorted} ${w.uah} 500"),
          draftLines(rows(2)) ==
            List(s"${w.mono} ${w.uah} -1000", s"${w.groceries} ${w.uah} 1000", s"${w.mono} ${w.uah} -5", s"${w.bankFees} ${w.uah} 5"),
          objects(rows(0).get("fields")).flatMap(f => field(f, "name").zip(field(f, "value"))).toMap.get("time").contains("2024-12-10T09:20:00Z"),
          entries == 0,
          saved == 0
        )
      },
      test("preview of an unsaved mapper uses it as posted, a skipped row says why") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          xyz = webhook(item(1)).replace(""""account":"abc"""", """"account":"xyz"""")
          r <- c.post("/api/imports/mappers/preview", previewBody(monoMapper(l, w, name = "Never saved"), xyz))
          row = rowsOf(r).head
        } yield assertTrue(
          r.status == Status.Ok,
          outcomeOf(row).get("kind").contains(Json.Str("Skipped")),
          outcomeOf(row).get("reason").contains(Json.Obj("kind" -> Json.Str("AccountUnresolved"), "value" -> Json.Str("xyz")))
        )
      },
      test("preview reports what the ledger would refuse and the draft is still shown") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          r      <- c.post("/api/imports/mappers/preview", previewBody(monoMapper(l, w), webhook(item(1, currency = 840))))
          row      = rowsOf(r).head
          problems = objects(outcomeOf(row).get("problems"))
        } yield assertTrue(
          r.status == Status.Ok,
          draftLines(row).headOption.contains(s"${w.mono} ${w.usd} -810.74"),
          problems.flatMap(field(_, "kind")) == List("AssetNotSupported"),
          problems.flatMap(field(_, "account")) == List(w.mono),
          problems.flatMap(field(_, "asset")) == List(w.usd)
        )
      },
      test("a large CSV statement is cut to 200 rows with the total") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          csv = s"""{"name":"CSV","format":"Csv","extract":{"delimiter":"Comma","header":true,"skipRows":0,"fields":[${fieldJson(
              "card",
              "card",
              "Text"
            )},${fieldJson("id", "id", "Text")},${fieldJson("time", "time", "DateTime", format = Some("Iso"))},${fieldJson(
              "amount",
              "amount",
              "Number"
            )}]},"bindings":{"account":{"lookup":"${l.cards}","field":"card"},"amount":"amount","datetime":"time","fees":[],"tags":[]}}"""
          sample = (List("card,id,time,amount") ++ (1 to 500).map(n => s"abc,$n,2026-03-10T10:00:00Z,-$n")).mkString("\n")
          r <- c.post("/api/imports/mappers/preview", previewBody(csv, sample))
        } yield assertTrue(r.status == Status.Ok, r.at("total").contains(Json.Num(500)), rowsOf(r).size == 200)
      },
      test("an unreadable sample, an oversized sample and an invalid mapper are refused") {
        for {
          routes <- TestApp.routes()
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          l      <- lookups(c, w)
          html   <- c.post("/api/imports/mappers/preview", previewBody(monoMapper(l, w), "<html>"))
          big    <- c.post("/api/imports/mappers/preview", previewBody(monoMapper(l, w), "x" * (1024 * 1024 + 1)))
          edge   <- c.post("/api/imports/mappers/preview", previewBody(monoMapper(l, w), "{" + " " * (1024 * 1024 - 2) + "}"))
          bad    <- c.post(
            "/api/imports/mappers/preview",
            previewBody(monoMapper(l, w, bindings = Some(monoBindings(l, w, amount = "sum"))), webhook(item(1)))
          )
        } yield assertTrue(
          html.status == Status.BadRequest,
          html.str("error").contains("MapperSampleUnreadable"),
          big.status == Status.BadRequest,
          violated(big) == List("sample"),
          edge.str("error").contains("MapperSampleUnreadable"),
          violated(bad) == List("mapper.bindings.amount")
        )
      },
      test("other wallets' lookups, mappers and references are invisible to SQL, cross-wallet writes are refused") {
        for {
          routes  <- TestApp.routes()
          (c, cw) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          w       <- world(c)
          theirs  <- world(x)
          mine    <- lookups(c, w)
          other   <- lookups(x, theirs)
          _       <- c.post("/api/imports/mappers", monoMapper(mine, w))
          _       <- x.post("/api/imports/mappers", monoMapper(other, theirs))
          app = Map("app.wallet_id" -> cw)
          lookupIds <- TestSql.asApp(app)("SELECT id::text FROM import_lookups ORDER BY id")
          mapperWs  <- TestSql.asApp(app)("SELECT DISTINCT wallet_id::text FROM import_mappers")
          refWs     <- TestSql.asApp(app)("SELECT DISTINCT wallet_id::text FROM import_mapper_lookups")
          nobody    <- TestSql.asApp(Map.empty)("SELECT id::text FROM import_lookups")
          insert    <- TestSql.refusal(app)(
            s"INSERT INTO import_lookups (wallet_id, id, name, target, entries) VALUES ($xw, 5, 'x', 'Account', '[]')"
          )
          update <-
            TestSql.asApp(app)(s"WITH u AS (UPDATE import_lookups SET name = 'x' WHERE wallet_id = $xw RETURNING id) SELECT count(*)::text FROM u")
        } yield assertTrue(
          lookupIds == List(mine.cards, mine.currencies, mine.mcc).sorted,
          mapperWs == List(cw),
          refWs == List(cw),
          nobody.isEmpty,
          insert.map(_.state).contains(TestSql.PolicyViolation),
          update == List("0")
        )
      },
      test("every endpoint needs a wallet token") {
        for {
          routes <- TestApp.routes()
          c      <- TestApp.caller(routes)
          rs     <- ZIO.foreach(
            List(
              c.get("/api/imports/lookups"),
              c.post("/api/imports/lookups", "{}"),
              c.get("/api/imports/lookups/1"),
              c.get("/api/imports/mappers"),
              c.post("/api/imports/mappers/preview", "{}"),
              c.delete("/api/imports/mappers/1")
            )
          )(identity)
        } yield assertTrue(rs.forall(_.status == Status.Unauthorized))
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
