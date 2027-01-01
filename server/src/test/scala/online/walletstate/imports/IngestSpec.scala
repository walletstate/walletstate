package online.walletstate.imports

import online.walletstate.common.ids.Snowflake
import online.walletstate.imports.ImportsFixtures.*
import online.walletstate.imports.IngestFixtures.*
import online.walletstate.imports.IngestSteps.*
import online.walletstate.testkit.ApiFixtures.{field, id, objects, quoted, violated}
import online.walletstate.testkit.{TestApp, TestHttp, TestPostgres, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object IngestSpec extends ZIOSpecDefault {

  private val ItemDelivery = "import_items_wallet_id_delivery_id_source_id_received_at_fkey"

  private def unknownCard(payload: String): String = payload.replace("\"account\":\"abc\"", "\"account\":\"xyz\"")

  private def withoutId(payload: String): String = payload.replace("\"id\":\"Zx1\",", "")

  private def problemKinds(o: Json.Obj): List[String] =
    o.get("outcome").collect { case out: Json.Obj => objects(out.get("problems")).flatMap(field(_, "kind")) }.getOrElse(Nil)

  private def outcome(o: Json.Obj): Json.Obj = o.get("outcome").collect { case out: Json.Obj => out }.get

  private def hasStatus(o: Json.Obj, status: String): Boolean = field(o, "status").contains(status)

  def spec =
    (suite("Imports ingest")(
      suite("Store deliveries")(
        test("an unreadable payload is kept with its problem and makes no items") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            r            <- hook(routes, secretOf(s), "<html>")
            ds           <- deliveriesOf(c, id(s))
            payload      <- c.get(s"/api/imports/deliveries/${field(ds.head, "id").get}/payload")
            items        <- itemsOf(c, id(s))
          } yield assertTrue(
            r.status == Status.Ok,
            ds.size == 1,
            ds.head.get("problem").exists(_.toString.contains("Unreadable")),
            payload.str("payload").contains("<html>"),
            items.isEmpty
          )
        },
        test("a payload over 1 MiB is stored without its text as too large") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            r            <- hook(routes, secretOf(s), "x" * (1024 * 1024 + 1))
            ds           <- deliveriesOf(c, id(s))
            payload      <- c.get(s"/api/imports/deliveries/${field(ds.head, "id").get}/payload")
            items        <- itemsOf(c, id(s))
          } yield assertTrue(
            r.status == Status.Ok,
            ds.head.get("problem").exists(_.toString.contains("TooLarge")),
            payload.at("payload").contains(Json.Null),
            items.isEmpty
          )
        },
        test("the raw payload is shown exactly as received") {
          val raw = "  " + webhook(item(1)).replace(",", ",\n   ") + "\n"
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), raw)
            ds           <- deliveriesOf(c, id(s))
            payload      <- c.get(s"/api/imports/deliveries/${field(ds.head, "id").get}/payload")
          } yield assertTrue(payload.str("payload").contains(raw))
        },
        test("the database refuses an item with another source or receiving time than its delivery's") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            other        <- createSource(c, m, "Mono White")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            wallet       <- TestSql.strings("SELECT wallet_id::text FROM import_items").map(_.head)
            app    = Map("app.wallet_id" -> wallet)
            insert = (source: String, received: String) =>
              s"""INSERT INTO import_items (wallet_id, id, delivery_id, source_id, idx, received_at, status, row, outcome, updated_at)
                 |SELECT wallet_id, 1, delivery_id, $source, 9, $received, 'Pending', row, outcome, updated_at FROM import_items LIMIT 1""".stripMargin
            anotherSource <- TestSql.refusal(app)(insert(id(other), "received_at"))
            anotherTime   <- TestSql.refusal(app)(insert("source_id", "received_at + interval '1 microsecond'"))
            both          <- TestSql.refusal(app)(insert(id(other), "received_at + interval '1 second'"))
            same          <- TestSql.refusal(app)(insert("source_id", "received_at"))
            moveSource    <- TestSql.refusal(app)(s"UPDATE import_items SET source_id = ${id(other)}")
            moveTime      <- TestSql.refusal(app)("UPDATE import_items SET received_at = received_at + interval '1 second'")
          } yield assertTrue(
            anotherSource.contains(TestSql.foreignKey(ItemDelivery)),
            anotherTime.contains(TestSql.foreignKey(ItemDelivery)),
            both.contains(TestSql.foreignKey(ItemDelivery)),
            same.isEmpty,
            moveSource.contains(TestSql.foreignKey(ItemDelivery)),
            moveTime.contains(TestSql.foreignKey(ItemDelivery))
          )
        },
        test("deliveries are listed newest first with their counts per status, in pages") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2, amount = 0)))
            _            <- hook(routes, secretOf(s), "<html>")
            _            <- hook(routes, secretOf(s), webhook(item(3)))
            all          <- deliveriesOf(c, id(s))
            page1        <- c.get(s"/api/imports/sources/${id(s)}/deliveries?limit=2")
            next = page1.str("next").get
            page2 <- c.get(s"/api/imports/sources/${id(s)}/deliveries?limit=2&cursor=$next")
            bad   <- c.get(s"/api/imports/sources/${id(s)}/deliveries?limit=0&cursor=zzz")
          } yield assertTrue(
            all.size == 3,
            all.flatMap(_.get("counts")).map(_.toString).head.contains("Pending"),
            all(1).get("problem").exists(_.toString.contains("Unreadable")),
            all(2).get("counts").exists(c => c.toString.contains("Skipped") && c.toString.contains("Pending")),
            objects(page1.at("items")).size == 2,
            objects(page2.at("items")).size == 1,
            page2.at("next").contains(Json.Null),
            bad.str("error").contains("ValidationFailed"),
            violated(bad).toSet == Set("limit", "cursor")
          )
        }
      ),
      suite("Items and their statuses")(
        test("a delivery of three rows has two pending items and a skipped one with its reason") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2, amount = 0), item(3)))
            st           <- statuses(c, id(s))
            items        <- itemsOf(c, id(s), "?status=Skipped")
          } yield assertTrue(
            st == List("Pending", "Skipped", "Pending"),
            outcome(items.head).get("kind").contains(Json.Str("Skipped")),
            outcome(items.head).toString.contains("ZeroAmount")
          )
        },
        test("an unknown card is skipped with its value") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), unknownCard(webhook(item(1))))
            items        <- itemsOf(c, id(s))
          } yield assertTrue(hasStatus(items.head, "Skipped"), items.head.toString.contains("AccountUnresolved"), items.head.toString.contains("xyz"))
        },
        test("a ledger problem fails the item and writes nothing") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), webhook(item(1, currency = 840)))
            items        <- itemsOf(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(hasStatus(items.head, "Failed"), problemKinds(items.head) == List("AssetNotSupported"), entries == 0)
        },
        test("items are listed newest first, filtered by status and in pages") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2, amount = 0), item(3)))
            _            <- hook(routes, secretOf(s), webhook(item(4)))
            ids          <- itemIds(c, id(s), "Pending")
            both         <- itemsOf(c, id(s), "?status=Pending&status=Skipped")
            page1        <- c.get(s"/api/imports/sources/${id(s)}/items?limit=2")
            page2        <- c.get(s"/api/imports/sources/${id(s)}/items?limit=2&cursor=${page1.str("next").get}")
            back         <- c.get(s"/api/imports/sources/${id(s)}/items?limit=2&cursor=${page2.str("prev").get}")
            bad          <- c.get(s"/api/imports/sources/${id(s)}/items?status=Sleeping&limit=500")
          } yield assertTrue(
            ids.size == 3,
            both.size == 4,
            objects(page1.at("items")).flatMap(field(_, "dedupKey")) == List("Zx4", "Zx3"),
            objects(page2.at("items")).flatMap(field(_, "dedupKey")) == List("Zx2", "Zx1"),
            page2.at("next").contains(Json.Null),
            objects(back.at("items")).flatMap(field(_, "dedupKey")) == List("Zx4", "Zx3"),
            bad.str("error").contains("ValidationFailed"),
            violated(bad).toSet == Set("status[0]", "limit")
          )
        }
      ),
      suite("Dedup key")(
        test("the key of a Field source is the field's text") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            items        <- itemsOf(c, id(s))
          } yield assertTrue(items.flatMap(field(_, "dedupKey")) == List("Zx1"))
        },
        test("the key of a Fields source is the JSON array of the values") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, dedup = """{"kind":"Fields","fields":["time","amount","description"]}""")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            items        <- itemsOf(c, id(s))
          } yield assertTrue(
            items.flatMap(field(_, "dedupKey")) == List("""["2024-12-10T09:20:00Z","-810.74","Сільпо"]""")
          )
        },
        test("a row without the key field is skipped for want of a dedup key") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), withoutId(webhook(item(1))))
            items        <- itemsOf(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(
            hasStatus(items.head, "Skipped"),
            items.head.toString.contains("MissingValue"),
            items.head.toString.contains("dedup"),
            entries == 0
          )
        },
        test("a payload hash keeps the rows of one delivery apart and makes the same payload a duplicate") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, dedup = """{"kind":"PayloadHash"}""")
            body = webhook(item(1), item(1))
            _     <- hook(routes, secretOf(s), body)
            first <- statuses(c, id(s))
            _     <- hook(routes, secretOf(s), body)
            all   <- statuses(c, id(s))
          } yield assertTrue(first == List("Pending", "Pending"), all == List("Pending", "Pending", "Duplicate", "Duplicate"))
        }
      ),
      suite("Dedup by key")(
        test("a redelivery writes nothing") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            st           <- statuses(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(st == List("Committed", "Duplicate"), entries == 1)
        },
        test("a discarded item stays discarded") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            _            <- c.post(s"/api/imports/sources/${id(s)}/discard", "{}")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            st           <- statuses(c, id(s))
          } yield assertTrue(st == List("Discarded", "Duplicate"))
        },
        test("the same key in another source is processed normally") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            black        <- createSource(c, m, "Mono Black", mode = "Auto")
            white        <- createSource(c, m, "Mono White", mode = "Auto")
            _            <- hook(routes, secretOf(black), webhook(item(1)))
            _            <- hook(routes, secretOf(white), webhook(item(1)))
            st           <- statuses(c, id(white))
            entries      <- TestSql.count("entries")
          } yield assertTrue(st == List("Committed"), entries == 2)
        },
        test("two deliveries of one key at the same time give one pending item and one duplicate") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            rs           <- ZIO.foreachPar(1 to 6)(_ => hook(routes, secretOf(s), webhook(item(1))))
            st           <- statuses(c, id(s))
          } yield assertTrue(
            rs.forall(_.status == Status.Ok),
            st.sorted == List("Duplicate", "Duplicate", "Duplicate", "Duplicate", "Duplicate", "Pending")
          )
        },
        test("two deliveries of one key at the same time write one entry in an Auto source") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- ZIO.foreachPar(1 to 4)(_ => hook(routes, secretOf(s), webhook(item(1))))
            st           <- statuses(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(st.count(_ == "Committed") == 1, st.count(_ == "Duplicate") == 3, entries == 1)
        }
      ),
      suite("Commit modes")(
        test("an Auto source writes on arrival as the member who last saved it") {
          for {
            routes       <- TestApp.routes()
            (c, w, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            items        <- itemsOf(c, id(s))
            entry = field(items.head, "entry").get
            read    <- c.get(s"/api/entries/$entry")
            authors <- TestSql.strings("SELECT updated_by::text FROM entries")
          } yield assertTrue(
            hasStatus(items.head, "Committed"),
            read.str("kind").contains("Spending"),
            read.str("description").contains("Сільпо"),
            read.body.contains("-810.74") && read.body.contains("810.74") && read.body.contains(w.mono) && read.body.contains(w.groceries),
            authors == List(s.str("updatedBy").get)
          )
        },
        test("a Review source waits") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            st           <- statuses(c, id(s))
            read         <- c.get(s"/api/imports/sources/${id(s)}")
            entries      <- TestSql.count("entries")
          } yield assertTrue(st == List("Pending"), read.at("pending").contains(Json.Num(1)), entries == 0)
        },
        test("an Auto source commits the others of a delivery when one is refused") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2, currency = 840), item(3)))
            st           <- statuses(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(st == List("Committed", "Failed", "Committed"), entries == 2)
        }
      ),
      suite("Journal apart from the ledger")(
        test("the delivery and its item are kept when the ledger refuses") {
          for {
            routes       <- TestApp.routes()
            (c, w, _, m) <- withMapper(routes, "alice")
            _            <- c.post(s"/api/accounts/${w.groceries}/retire")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            items        <- itemsOf(c, id(s))
            ds           <- deliveriesOf(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(ds.size == 1, hasStatus(items.head, "Failed"), problemKinds(items.head) == List("AccountRetired"), entries == 0)
        },
        test("an account retired after the mapping fails the item at commit and the others are committed") {
          for {
            routes       <- TestApp.routes()
            (c, w, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2, mcc = 5811, description = "Кафе")))
            _            <- c.post(s"/api/accounts/${w.restaurants}/retire")
            r            <- c.post(s"/api/imports/sources/${id(s)}/commit", "{}")
            st           <- statuses(c, id(s))
            items        <- itemsOf(c, id(s), "?status=Failed")
            entries      <- TestSql.count("entries")
          } yield assertTrue(
            r.status == Status.Ok,
            st == List("Committed", "Failed"),
            problemKinds(items.head) == List("AccountRetired"),
            entries == 1
          )
        },
        test("two members committing the same item at the same time write one entry") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            target       <- itemIds(c, id(s), "Pending").map(_.head)
            body = s"""{"items":["$target"]}"""
            rs      <- ZIO.foreachPar(1 to 4)(_ => c.post(s"/api/imports/sources/${id(s)}/commit", body))
            st      <- statuses(c, id(s))
            entries <- TestSql.count("entries")
          } yield assertTrue(
            st == List("Committed"),
            entries == 1,
            rs.forall(r => r.status == Status.Ok || r.status == Status.Conflict),
            rs.exists(_.status == Status.Ok)
          )
        },
        test("an interrupted commit is visible and can be discarded") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2)))
            _            <- TestSql.execute("UPDATE import_items SET status = 'Committing' WHERE dedup_key = 'Zx1'")
            seen         <- statuses(c, id(s))
            stuck        <- itemIds(c, id(s), "Committing").map(_.head)
            commit       <- c.post(s"/api/imports/sources/${id(s)}/commit", s"""{"items":["$stuck"]}""")
            all          <- c.post(s"/api/imports/sources/${id(s)}/commit", "{}")
            discard      <- c.post(s"/api/imports/sources/${id(s)}/discard", s"""{"items":["$stuck"]}""")
            after        <- statuses(c, id(s))
          } yield assertTrue(
            seen == List("Committing", "Pending"),
            commit.str("error").contains("ItemsNotPending"),
            all.status == Status.Ok,
            discard.status == Status.Ok,
            after == List("Discarded", "Committed")
          )
        }
      ),
      suite("Review pending items")(
        test("members commit selected items") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2)))
            pending      <- itemIds(c, id(s), "Pending")
            r            <- c.post(s"/api/imports/sources/${id(s)}/commit", s"""{"items":["${pending.head}"]}""")
            st           <- statuses(c, id(s))
            authors      <- TestSql.strings("SELECT updated_by::text FROM entries")
          } yield assertTrue(
            r.status == Status.Ok,
            idsOf(r) == List(pending.head),
            objects(Some(r.json)).forall(o => hasStatus(o, "Committed") && o.get("entry").exists(_ != Json.Null)),
            st == List("Committed", "Pending"),
            authors == List(s.str("updatedBy").get)
          )
        },
        test("members commit all pending items in row order") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2), item(3)))
            r            <- c.post(s"/api/imports/sources/${id(s)}/commit", "{}")
            st           <- statuses(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(idsOf(r).size == 3, st == List("Committed", "Committed", "Committed"), entries == 3)
        },
        test("an item that is not pending refuses the whole commit") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2)))
            pending      <- itemIds(c, id(s), "Pending")
            _            <- c.post(s"/api/imports/sources/${id(s)}/commit", s"""{"items":["${pending.head}"]}""")
            r            <- c.post(s"/api/imports/sources/${id(s)}/commit", s"""{"items":["${pending.head}","${pending(1)}"]}""")
            st           <- statuses(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(
            r.status == Status.Conflict,
            r.str("error").contains("ItemsNotPending"),
            r.at("details", "items").exists(_.toString.contains(pending.head)),
            st == List("Committed", "Pending"),
            entries == 1
          )
        },
        test("items of another source, and bad lists, are refused") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            a            <- createSource(c, m, "A")
            b            <- createSource(c, m, "B")
            _            <- hook(routes, secretOf(a), webhook(item(1)))
            _            <- hook(routes, secretOf(b), webhook(item(1)))
            foreign      <- itemIds(c, id(b), "Pending").map(_.head)
            notFound     <- c.post(s"/api/imports/sources/${id(a)}/commit", s"""{"items":["$foreign"]}""")
            discardOther <- c.post(s"/api/imports/sources/${id(a)}/discard", s"""{"items":["$foreign"]}""")
            empty        <- c.post(s"/api/imports/sources/${id(a)}/commit", """{"items":[]}""")
            many         <- c.post(s"/api/imports/sources/${id(a)}/discard", s"""{"items":${quoted((1 to 501).map(_.toString).toList)}}""")
            st           <- statuses(c, id(b))
          } yield assertTrue(
            notFound.status == Status.NotFound,
            notFound.str("error").contains("ItemsNotFound"),
            discardOther.str("error").contains("ItemsNotFound"),
            empty.str("error").contains("ValidationFailed"),
            violated(empty) == List("items"),
            violated(many) == List("items"),
            st == List("Pending")
          )
        },
        test("members discard selected or all pending items") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1), item(2), item(3)))
            pending      <- itemIds(c, id(s), "Pending")
            one          <- c.post(s"/api/imports/sources/${id(s)}/discard", s"""{"items":["${pending.head}"]}""")
            all          <- c.post(s"/api/imports/sources/${id(s)}/discard", "{}")
            again        <- c.post(s"/api/imports/sources/${id(s)}/discard", s"""{"items":["${pending.head}"]}""")
            st           <- statuses(c, id(s))
            entries      <- TestSql.count("entries")
          } yield assertTrue(
            idsOf(one) == List(pending.head),
            idsOf(all).size == 2,
            again.str("error").contains("ItemsNotPending"),
            st == List("Discarded", "Discarded", "Discarded"),
            entries == 0
          )
        }
      ),
      suite("Re-map items")(
        test("a fixed lookup rescues a skipped item, and committed items are not touched") {
          for {
            routes       <- TestApp.routes()
            (c, w, l, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            _            <- hook(routes, secretOf(s), unknownCard(webhook(item(2))))
            before       <- statuses(c, id(s))
            entryBefore  <- TestSql.strings("SELECT id::text FROM entries")
            _            <- c.put(s"/api/imports/lookups/${l.cards}", updateBody("Mono cards", List(exact("abc", w.mono), exact("xyz", w.mono))))
            r            <- c.post(s"/api/imports/sources/${id(s)}/remap")
            after        <- statuses(c, id(s))
            entryAfter   <- TestSql.strings("SELECT id::text FROM entries")
            items        <- itemsOf(c, id(s), "?status=Pending")
          } yield assertTrue(
            before == List("Committed", "Skipped"),
            r.status == Status.Ok,
            r.at("counts").exists(_.toString.contains("Pending")),
            after == List("Committed", "Pending"),
            entryAfter == entryBefore,
            items.head.get("outcome").exists(_.toString.contains("Drafted"))
          )
        },
        test("a result stays pending in an Auto source, and pending items are mapped again with the current mapper") {
          for {
            routes       <- TestApp.routes()
            (c, w, l, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            _            <- hook(routes, secretOf(s), unknownCard(webhook(item(1))))
            _            <- c.put(s"/api/imports/lookups/${l.cards}", updateBody("Mono cards", List(exact("abc", w.mono), exact("xyz", w.mono))))
            _            <- c.post(s"/api/imports/sources/${id(s)}/remap")
            first        <- statuses(c, id(s))
            // Pending items are mapped again too: the draft follows the changed lookup
            _       <- c.put(s"/api/imports/lookups/${l.mcc}", updateBody("MCC", List(range("5411", "5411", w.restaurants))))
            _       <- c.post(s"/api/imports/sources/${id(s)}/remap")
            items   <- itemsOf(c, id(s))
            entries <- TestSql.count("entries")
          } yield assertTrue(
            first == List("Pending"),
            items.size == 1,
            hasStatus(items.head, "Pending"),
            items.head.toString.contains(w.restaurants),
            entries == 0
          )
        },
        test("an unreadable delivery is read again with the fixed mapper") {
          for {
            routes       <- TestApp.routes()
            (c, w, l, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            wrongPath = monoMapper(l, w).replace("data.statementItem", "data.items")
            _      <- c.put(s"/api/imports/mappers/$m", wrongPath)
            _      <- hook(routes, secretOf(s), webhook(item(1)))
            broken <- deliveriesOf(c, id(s))
            _      <- c.put(s"/api/imports/mappers/$m", monoMapper(l, w))
            _      <- c.post(s"/api/imports/sources/${id(s)}/remap")
            fixed  <- deliveriesOf(c, id(s))
            st     <- statuses(c, id(s))
          } yield assertTrue(
            broken.head.get("problem").exists(_.toString.contains("Unreadable")),
            fixed.head.get("problem").forall(_ == Json.Null),
            st == List("Pending")
          )
        },
        test("a stored delivery with no items, left by an interrupted processing, is processed by re-map") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            _            <- TestSql.execute("DELETE FROM import_items")
            before       <- statuses(c, id(s))
            _            <- c.post(s"/api/imports/sources/${id(s)}/remap")
            after        <- statuses(c, id(s))
          } yield assertTrue(before.isEmpty, after == List("Pending"))
        },
        test("discarded items stay discarded and a duplicate stays a duplicate") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            _            <- c.post(s"/api/imports/sources/${id(s)}/discard", "{}")
            _            <- hook(routes, secretOf(s), webhook(item(1)))
            r            <- c.post(s"/api/imports/sources/${id(s)}/remap")
            st           <- statuses(c, id(s))
          } yield assertTrue(r.status == Status.Ok, st == List("Discarded", "Duplicate"))
        }
      ),
      suite("Receive a webhook delivery")(
        test("a GET stores nothing and answers 200") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            url = TestHttp.url(s"/api/imports/hooks/${secretOf(s)}")
            get        <- TestHttp.run(routes, Request.get(url))
            deliveries <- TestSql.count("import_deliveries")
          } yield assertTrue(get.status == Status.Ok, get.body.isEmpty, deliveries == 0)
        },
        test("Monobank posts a statement item to an Auto source") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            r            <- hook(routes, secretOf(s), webhook(item(1)))
            ds           <- deliveriesOf(c, id(s))
            st           <- statuses(c, id(s))
            entries      <- c.get("/api/entries")
          } yield assertTrue(
            r.status == Status.Ok,
            r.body.isEmpty,
            ds.size == 1,
            st == List("Committed"),
            entries.at("items").exists(_.toString.contains("Сільпо"))
          )
        },
        test("an unknown secret stores nothing in any wallet and answers 200") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            _            <- createSource(c, m)
            unknown      <- hook(routes, "A" * 43, webhook(item(1)))
            short        <- hook(routes, "nope", webhook(item(1)))
            deliveries   <- TestSql.count("import_deliveries")
          } yield assertTrue(unknown.status == Status.Ok, short.status == Status.Ok, unknown.body.isEmpty, deliveries == 0)
        },
        test("an inactive source stores nothing and answers 200") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, active = false)
            r            <- hook(routes, secretOf(s), webhook(item(1)))
            deliveries   <- TestSql.count("import_deliveries")
            _            <- c.put(s"/api/imports/sources/${id(s)}", sourceBody("Mono Black", m))
            on           <- hook(routes, secretOf(s), webhook(item(1)))
            after        <- TestSql.count("import_deliveries")
          } yield assertTrue(r.status == Status.Ok, deliveries == 0, on.status == Status.Ok, after == 1)
        },
        test("a body that is not JSON still answers 200 and is stored as unreadable") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m)
            r            <- hook(routes, secretOf(s), "not json at all", Some("text/plain"))
            ds           <- deliveriesOf(c, id(s))
          } yield assertTrue(r.status == Status.Ok, ds.head.get("problem").exists(_.toString.contains("Unreadable")))
        },
        test("the secret is never logged") {
          for {
            routes       <- TestApp.routes()
            (c, _, _, m) <- withMapper(routes, "alice")
            s            <- createSource(c, m, mode = "Auto")
            secret = secretOf(s)
            _   <- hook(routes, secret, webhook(item(1)))
            _   <- hook(routes, secret, "<html>")
            _   <- hook(routes, "B" * 43, webhook(item(1)))
            _   <- TestHttp.run(routes, Request.get(TestHttp.url(s"/api/imports/hooks/$secret")))
            _   <- c.post(s"/api/imports/sources/${id(s)}/rotate-secret")
            out <- ZTestLogger.logOutput
            lines     = out.map(e => s"${e.message()} ${e.annotations} ${e.cause}")
            hookLines = lines.filter(_.contains("/api/imports/hooks/"))
          } yield assertTrue(
            lines.nonEmpty,
            !lines.exists(_.contains(secret)),
            !lines.exists(_.contains("B" * 43)),
            hookLines.nonEmpty,
            hookLines.forall(_.contains("/api/imports/hooks/***"))
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
