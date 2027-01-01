package online.walletstate.imports

import online.walletstate.common.ids.Snowflake
import online.walletstate.imports.ImportsFixtures.*
import online.walletstate.imports.IngestFixtures.*
import online.walletstate.imports.IngestSteps.*
import online.walletstate.testkit.ApiFixtures.{field, id, member, objects, violated}
import online.walletstate.testkit.{TestApp, TestPostgres, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object SourcesSpec extends ZIOSpecDefault {

  private def secretRegex = "^[A-Za-z0-9_-]{43}$"

  def spec =
    (suite("Imports sources")(
      test("member creates a webhook source") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          r            <- createSource(c, m, mode = "Auto")
          read         <- c.get(s"/api/imports/sources/${id(r)}")
        } yield assertTrue(
          r.status == Status.Created,
          r.str("kind").contains("Webhook"),
          r.str("name").contains("Mono Black"),
          r.str("mapper").contains(m),
          r.at("dedup", "kind").contains(Json.Str("Field")),
          r.str("commitMode").contains("Auto"),
          r.at("isActive").contains(Json.Bool(true)),
          r.at("pending").contains(Json.Num(0)),
          r.at("counts").contains(Json.Arr()),
          r.at("lastDeliveryAt").forall(_ == Json.Null),
          r.str("updatedBy").exists(_.nonEmpty),
          secretOf(r).matches(secretRegex),
          read.status == Status.Ok,
          read.body == r.body
        )
      },
      test("every dedup variant is saved and read back") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          field        <- createSource(c, m, "A")
          fields       <- createSource(c, m, "B", dedup = """{"kind":"Fields","fields":["time","amount","description"]}""")
          row          <- createSource(c, m, "C", dedup = """{"kind":"RowHash"}""")
          payload      <- createSource(c, m, "D", dedup = """{"kind":"PayloadHash"}""")
        } yield assertTrue(
          List(field, fields, row, payload).forall(_.status == Status.Created),
          fields.at("dedup", "fields").exists(_.toString.contains("amount")),
          row.at("dedup", "kind").contains(Json.Str("RowHash")),
          payload.at("dedup", "kind").contains(Json.Str("PayloadHash"))
        )
      },
      test("a dedup field the mapper does not have, or a Field key on a date, is refused") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          unknown      <- createSource(c, m, dedup = dedupField("txId"))
          date         <- createSource(c, m, dedup = dedupField("time"))
          inFields     <- createSource(c, m, dedup = """{"kind":"Fields","fields":["id","txId"]}""")
          dateInFields <- createSource(c, m, "Dates", dedup = """{"kind":"Fields","fields":["id","time"]}""")
          saved        <- createSource(c, m)
          put          <- c.put(s"/api/imports/sources/${id(saved)}", sourceBody("Mono Black", m, dedup = dedupField("txId")))
          sources      <- TestSql.count("import_sources")
        } yield assertTrue(
          unknown.status == Status.BadRequest,
          unknown.str("error").contains("SourceDedupFieldInvalid"),
          unknown.str("details", "field").contains("txId"),
          date.str("error").contains("SourceDedupFieldInvalid"),
          date.str("details", "field").contains("time"),
          inFields.str("details", "field").contains("txId"),
          dateInFields.status == Status.Created,
          put.str("error").contains("SourceDedupFieldInvalid"),
          sources == 2
        )
      },
      test("body rules report the field path") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          bad          <- c.post("/api/imports/sources", newSourceBody("  ", m, dedup = """{"kind":"Fields","fields":["id"]}""", mode = "Sometimes"))
          dup          <- c.post("/api/imports/sources", newSourceBody("A", m, dedup = """{"kind":"Fields","fields":["id","id"]}"""))
          kind         <- c.post("/api/imports/sources", newSourceBody("A", m).replace("\"Webhook\"", "\"File\""))
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad).toSet == Set("name", "dedup.fields", "commitMode"),
          violated(dup) == List("dedup.fields[1]"),
          violated(kind) == List("kind")
        )
      },
      test("a mapper of another wallet is not found") {
        for {
          routes       <- TestApp.routes()
          (_, _, _, m) <- withMapper(routes, "alice")
          (x, _)       <- member(routes, "bob")
          r            <- createSource(x, m)
        } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("SourceMapperNotFound"))
      },
      test("name taken, case-insensitively, and the 21st source") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          first        <- createSource(c, m, "Mono Black")
          taken        <- createSource(c, m, "mono black")
          _            <- ZIO.foreachDiscard(2 to 20)(n => createSource(c, m, s"S$n"))
          last         <- createSource(c, m, "S21")
          two <- c.get("/api/imports/sources").map(r => objects(Some(r.json)).find(o => field(o, "name").contains("S2")).flatMap(o => field(o, "id")))
          rename <- c.put(s"/api/imports/sources/${two.get}", sourceBody("MONO BLACK", m))
        } yield assertTrue(
          first.status == Status.Created,
          taken.status == Status.Conflict,
          taken.str("error").contains("SourceNameTaken"),
          last.status == Status.Conflict,
          last.str("error").contains("SourceLimitReached"),
          rename.status == Status.Conflict,
          rename.str("error").contains("SourceNameTaken")
        )
      },
      test("update replaces the settings and makes the caller the last to save") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          s            <- createSource(c, m, mode = "Auto")
          put  <- c.put(s"/api/imports/sources/${id(s)}", sourceBody("Renamed", m, dedup = """{"kind":"RowHash"}""", mode = "Review", active = false))
          list <- c.get("/api/imports/sources")
        } yield assertTrue(
          put.status == Status.Ok,
          put.str("name").contains("Renamed"),
          put.str("commitMode").contains("Review"),
          put.at("isActive").contains(Json.Bool(false)),
          put.at("dedup", "kind").contains(Json.Str("RowHash")),
          secretOf(put) == secretOf(s),
          objects(Some(list.json)).flatMap(field(_, "name")) == List("Renamed")
        )
      },
      test("sources are listed by name with their pending count and last delivery") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          b            <- createSource(c, m, "b source")
          a            <- createSource(c, m, "A source")
          _            <- hook(routes, secretOf(a), webhook(item(1), item(2)))
          list         <- c.get("/api/imports/sources")
          rows = objects(Some(list.json))
        } yield assertTrue(
          rows.flatMap(field(_, "name")) == List("A source", "b source"),
          rows.head.get("pending").contains(Json.Num(2)),
          rows.head.get("lastDeliveryAt").exists(_ != Json.Null),
          rows(1).get("pending").contains(Json.Num(0)),
          rows(1).get("lastDeliveryAt").forall(_ == Json.Null),
          b.status == Status.Created
        )
      },
      test("a source is read with its item counts per status, in the list too") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          a            <- createSource(c, m, "A source")
          b            <- createSource(c, m, "B source")
          _            <- hook(routes, secretOf(a), webhook(item(1), item(2), item(3, amount = 0)))
          _            <- hook(routes, secretOf(a), webhook(item(1)))
          pending      <- itemIds(c, id(a), "Pending")
          _            <- c.post(s"/api/imports/sources/${id(a)}/commit", s"""{"items":["${pending.head}"]}""")
          _            <- hook(routes, secretOf(b), webhook(item(1)))
          counts = (o: Json.Obj) => objects(o.get("counts")).map(x => field(x, "status").get -> x.get("count"))
          one  <- c.get(s"/api/imports/sources/${id(a)}")
          list <- c.get("/api/imports/sources").map(r => objects(Some(r.json)))
        } yield assertTrue(
          one.at("pending").contains(Json.Num(1)),
          objects(one.at("counts")).flatMap(field(_, "status")) == List("Pending", "Committed", "Duplicate", "Skipped"),
          one.at("counts").exists(_.toString.contains("\"count\":1")),
          list.size == 2,
          objects(list.head.get("counts")).flatMap(field(_, "status")) == List("Pending", "Committed", "Duplicate", "Skipped"),
          objects(list(1).get("counts")).flatMap(field(_, "status")) == List("Pending"),
          counts(list(1)).size == 1
        )
      },
      test("ids of another wallet are not found") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          (x, _)       <- member(routes, "bob")
          s            <- createSource(c, m)
          _            <- hook(routes, secretOf(s), webhook(item(1)))
          sid = id(s)
          delivery <- deliveriesOf(c, sid).map(_.head).map(d => field(d, "id").get)
          rs       <- ZIO.foreach(
            List(
              x.get(s"/api/imports/sources/$sid"),
              x.put(s"/api/imports/sources/$sid", sourceBody("X", m)),
              x.delete(s"/api/imports/sources/$sid"),
              x.post(s"/api/imports/sources/$sid/rotate-secret"),
              x.get(s"/api/imports/sources/$sid/items"),
              x.get(s"/api/imports/sources/$sid/deliveries"),
              x.post(s"/api/imports/sources/$sid/commit", "{}"),
              x.post(s"/api/imports/sources/$sid/discard", "{}"),
              x.post(s"/api/imports/sources/$sid/remap")
            )
          )(identity)
          payload <- x.get(s"/api/imports/deliveries/$delivery/payload")
          list    <- x.get("/api/imports/sources")
        } yield assertTrue(
          rs.forall(r => r.status == Status.NotFound && r.str("error").contains("SourceNotFound")),
          payload.status == Status.NotFound,
          payload.str("error").contains("DeliveryNotFound"),
          list.json == Json.Arr()
        )
      },
      test("a source with committed items cannot be deleted, but can be deactivated") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          s            <- createSource(c, m, mode = "Auto")
          _            <- hook(routes, secretOf(s), webhook(item(1)))
          del          <- c.delete(s"/api/imports/sources/${id(s)}")
          off          <- c.put(s"/api/imports/sources/${id(s)}", sourceBody("Mono Black", m, active = false))
          still        <- TestSql.count("import_sources")
        } yield assertTrue(
          del.status == Status.Conflict,
          del.str("error").contains("SourceHasEntries"),
          off.status == Status.Ok,
          still == 1
        )
      },
      test("an unused source is deleted with its deliveries and items") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          s            <- createSource(c, m)
          _            <- hook(routes, secretOf(s), webhook(item(1, amount = 0)))
          _            <- hook(routes, secretOf(s), webhook(item(2)))
          pending      <- itemIds(c, id(s), "Pending")
          _            <- c.post(s"/api/imports/sources/${id(s)}/discard", "{}")
          before       <- TestSql.count("import_items")
          deliveriesIn <- TestSql.count("import_deliveries")
          del          <- c.delete(s"/api/imports/sources/${id(s)}")
          deliveries   <- TestSql.count("import_deliveries")
          items        <- TestSql.count("import_items")
          sources      <- TestSql.count("import_sources")
        } yield assertTrue(
          pending.size == 1,
          before == 2,
          deliveriesIn == 2,
          del.status == Status.NoContent,
          deliveries == 0,
          items == 0,
          sources == 0
        )
      },
      test("a secret is generated per source and differs from every other") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          (x, _)       <- member(routes, "bob")
          wx           <- world(x)
          lx           <- lookups(x, wx)
          mx           <- x.post("/api/imports/mappers", monoMapper(lx, wx)).map(id)
          a            <- createSource(c, m, "A")
          b            <- createSource(c, m, "B")
          z            <- createSource(x, mx, "A")
        } yield assertTrue(Set(secretOf(a), secretOf(b), secretOf(z)).size == 3, Set(a, b, z).forall(r => secretOf(r).matches(secretRegex)))
      },
      test("rotation retires the old URL and the new one receives") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          s            <- createSource(c, m)
          s1 = secretOf(s)
          rotated <- c.post(s"/api/imports/sources/${id(s)}/rotate-secret")
          s2 = secretOf(rotated)
          old      <- hook(routes, s1, webhook(item(1)))
          afterOld <- TestSql.count("import_deliveries")
          fresh    <- hook(routes, s2, webhook(item(1)))
          afterNew <- TestSql.count("import_deliveries")
          read     <- c.get(s"/api/imports/sources/${id(s)}")
        } yield assertTrue(
          rotated.status == Status.Ok,
          s1 != s2,
          s2.matches(secretRegex),
          old.status == Status.Ok,
          afterOld == 0,
          fresh.status == Status.Ok,
          afterNew == 1,
          secretOf(read) == s2
        )
      },
      test("a mapper used by a source cannot be deleted") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          s            <- createSource(c, m)
          del          <- c.delete(s"/api/imports/mappers/$m")
          still        <- c.get(s"/api/imports/mappers/$m")
          _            <- c.delete(s"/api/imports/sources/${id(s)}")
          free         <- c.delete(s"/api/imports/mappers/$m")
        } yield assertTrue(
          del.status == Status.Conflict,
          del.str("error").contains("MapperInUse"),
          del.at("details", "sources").exists(_.toString.contains(id(s))),
          still.status == Status.Ok,
          free.status == Status.NoContent
        )
      },
      test("a mapper cannot lose or retype a field a dedup key uses") {
        for {
          routes       <- TestApp.routes()
          (c, w, l, m) <- withMapper(routes, "alice")
          s            <- createSource(c, m, dedup = """{"kind":"Fields","fields":["description","id"]}""")
          without = monoMapper(l, w, fields = monoFields.filterNot(_.contains("\"name\":\"id\"")))
          retyped = monoMapper(l, w, fields = monoFields.map(f => if (f.contains("\"name\":\"id\"")) fieldJson("id", "id", "Number") else f))
          lost   <- c.put(s"/api/imports/mappers/$m", without)
          retype <- c.put(s"/api/imports/mappers/$m", retyped)
          kept   <- c.put(s"/api/imports/mappers/$m", monoMapper(l, w, name = "Monobank 2"))
          row    <- createSource(c, m, "Hash", dedup = """{"kind":"RowHash"}""")
          _      <- c.delete(s"/api/imports/sources/${id(s)}")
          freed  <- c.put(s"/api/imports/mappers/$m", without)
        } yield assertTrue(
          lost.status == Status.Conflict,
          lost.str("error").contains("MapperFieldInUse"),
          lost.str("details", "field").contains("description") || lost.str("details", "field").contains("id"),
          lost.at("details", "sources").exists(_.toString.contains(id(s))),
          retype.status == Status.Conflict,
          retype.str("error").contains("MapperFieldInUse"),
          kept.status == Status.Ok,
          row.status == Status.Created,
          freed.status == Status.Ok
        )
      },
      test("another wallet's items are invisible, and a secret reads one source only") {
        for {
          routes       <- TestApp.routes()
          (c, _, _, m) <- withMapper(routes, "alice")
          (x, wx)      <- member(routes, "bob")
          w2           <- world(x)
          l2           <- lookups(x, w2)
          mx           <- x.post("/api/imports/mappers", monoMapper(l2, w2)).map(id)
          a            <- createSource(c, m, "A")
          b            <- createSource(x, mx, "B")
          _            <- hook(routes, secretOf(a), webhook(item(1)))
          _            <- hook(routes, secretOf(b), webhook(item(1)))
          wa           <- c.get("/api/wallets/current").map(_.str("id").get)
          mine         <- TestSql.asApp(Map("app.wallet_id" -> wa))("SELECT id FROM import_items")
          all          <- TestSql.strings("SELECT id FROM import_items")
          named        <- TestSql.asApp(Map("app.hook_secret" -> secretOf(a)))("SELECT id FROM import_sources")
          none         <- TestSql.asApp(Map.empty)("SELECT id FROM import_sources")
          cannot       <- TestSql.asApp(Map("app.hook_secret" -> secretOf(a)))("SELECT id FROM import_items")
          forged       <- TestSql.asApp(Map("app.hook_secret" -> "nope"))("SELECT id FROM import_sources")
        } yield assertTrue(
          all.size == 2,
          mine.size == 1,
          named == List(id(a)),
          none.isEmpty,
          cannot.isEmpty,
          forged.isEmpty,
          wx.nonEmpty
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
