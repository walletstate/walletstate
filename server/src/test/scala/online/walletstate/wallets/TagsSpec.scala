package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object TagsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def violated(r: TestResponse): List[(String, String)] =
    objects(r.at("details", "fields")).flatMap(f => field(f, "field").map(_ -> field(f, "rule").getOrElse("")))

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  // "key=value" pairs as the API's tag list
  private def tags(pairs: String*): String =
    pairs.map(_.split("=", 2)).map(p => s"""{"key":"${p(0)}","value":"${p(1)}"}""").mkString("[", ",", "]")

  // The pairs of a listing as "key=value:count"
  private def listed(r: TestResponse): List[String] =
    objects(Some(r.json)).flatMap { s =>
      val key = field(s, "key").get
      objects(s.get("values")).map(v => s"$key=${field(v, "value").get}:${v.get("count").collect { case Json.Num(n) => n.intValue }.get}")
    }

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- c.createWallet(s"Гаманець $username")
    } yield c

  private final case class World(uah: String, mono: String, cash: String, groceries: String)

  private def world(c: TestApp.Caller): Task[World] = {
    def account(tpe: String, name: String, tagged: List[String] = Nil, assets: List[String] = Nil) =
      c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":${tags(tagged*)}}""").map(id)
    for {
      uah  <- c.post("/api/assets", """{"type":"Fiat","ticker":"UAH","name":"UAH","identifiers":[]}""").map(id)
      mono <- account("Asset", "Mono Black")
      cash <- account("Asset", "Готівка")
      groc <- account("Expense", "Продукти")
    } yield World(uah, mono, cash, groc)
  }

  private def posting(account: String, asset: String, amount: String, tagged: List[String] = Nil) =
    s"""{"account":"$account","asset":"$asset","amount":"$amount","tags":${tags(tagged*)}}"""

  private def entry(
      c: TestApp.Caller,
      w: World,
      at: String = "2026-03-10T10:00:00Z",
      entryTags: List[String] = Nil,
      from: List[String] = Nil,
      to: List[String] = Nil
  ) =
    c.post(
      "/api/entries",
      s"""{"datetime":"$at","tags":${tags(entryTags*)},"postings":[${posting(w.mono, w.uah, "-1", from)},${posting(
          w.groceries,
          w.uah,
          "1",
          to
        )}]}"""
    )

  private def ids(r: TestResponse): List[String] = objects(r.at("items")).flatMap(field(_, "id"))

  private def amounts(r: TestResponse, key: String): List[BigDecimal] =
    objects(r.at("items")).flatMap(field(_, key)).map(BigDecimal(_))

  def spec =
    (suite("Tags")(
      test("keys with their values for one kind") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          uah    <- c.post("/api/assets", """{"type":"Fiat","ticker":"UAH","name":"UAH","identifiers":[]}""").map(id)
          _      <- ZIO.foreach(List("A" -> "bank=mono", "B" -> "bank=privat", "C" -> "type=crypto")) { (name, t) =>
            c.post("/api/accounts", s"""{"type":"Asset","name":"$name","supportedAssets":${quoted(List(uah))},"tags":${tags(t)}}""")
          }
          r <- c.get("/api/tags?entity=Account")
        } yield assertTrue(r.status == Status.Ok, listed(r) == List("bank=mono:1", "bank=privat:1", "type=crypto:1"))
      },
      test("kinds do not mix") {
        for {
          routes   <- TestApp.routes()
          c        <- member(routes, "alice")
          w        <- world(c)
          _        <- c.post("/api/accounts", s"""{"type":"Asset","name":"Tagged","supportedAssets":[],"tags":${tags("project=alpha")}}""")
          _        <- entry(c, w, entryTags = List("project=beta"))
          accounts <- c.get("/api/tags?entity=Account")
          entries  <- c.get("/api/tags?entity=Entry")
        } yield assertTrue(listed(accounts) == List("project=alpha:1"), listed(entries) == List("project=beta:1"))
      },
      test("no entity unions all kinds") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          _      <- c.post("/api/accounts", s"""{"type":"Asset","name":"Tagged","supportedAssets":[],"tags":${tags("bank=mono")}}""")
          _      <- c.post("/api/subjects", s"""{"name":"Київ","tags":${tags("city=kyiv")}}""")
          _      <- entry(c, w, entryTags = List("trip=lviv"), to = List("trip=odesa"))
          all    <- c.get("/api/tags")
        } yield assertTrue(listed(all) == List("bank=mono:1", "city=kyiv:1", "trip=lviv:1", "trip=odesa:1"))
      },
      test("old versions and deleted entries do not count") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          first  <- entry(c, w, entryTags = List("trip=lviv"))
          gone   <- entry(c, w, entryTags = List("trip=kyiv"))
          _      <- c.put(
            s"/api/entries/${id(first)}",
            s"""{"version":1,"datetime":"2026-03-10T10:00:00Z","tags":${tags("trip=odesa")},"postings":[${posting(
                w.mono,
                w.uah,
                "-1"
              )},${posting(w.groceries, w.uah, "1")}]}"""
          )
          _ <- c.delete(s"/api/entries/${id(gone)}?version=1")
          r <- c.get("/api/tags?entity=Entry")
        } yield assertTrue(listed(r) == List("trip=odesa:1"))
      },
      test("retired accounts still count") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          old    <- c.post("/api/accounts", s"""{"type":"Asset","name":"Old","supportedAssets":[],"tags":${tags("bank=old")}}""").map(id)
          _      <- c.post(s"/api/accounts/$old/retire")
          r      <- c.get("/api/tags?entity=Account")
        } yield assertTrue(listed(r) == List("bank=old:1"))
      },
      test("another wallet's tags are not listed") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          x      <- member(routes, "bob")
          _      <- x.post("/api/accounts", s"""{"type":"Asset","name":"Theirs","supportedAssets":[],"tags":${tags("only=x")}}""")
          _      <- c.post("/api/accounts", s"""{"type":"Asset","name":"Mine","supportedAssets":[],"tags":${tags("mine=y")}}""")
          r      <- c.get("/api/tags")
        } yield assertTrue(listed(r) == List("mine=y:1"))
      },
      test("keys and values are ordered by code point and counted per entity") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          _      <- ZIO.foreach(List("Z=b", "a=b", "a=B", "a=b").zipWithIndex) { (t, n) =>
            c.post("/api/subjects", s"""{"name":"s$n","tags":${tags(t)}}""")
          }
          r <- c.get("/api/tags?entity=Subject")
        } yield assertTrue(listed(r) == List("Z=b:1", "a=B:1", "a=b:2"))
      },
      test("an invalid kind is a bad request") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          bad    <- c.get("/api/tags?entity=Asset")
        } yield assertTrue(bad.status == Status.BadRequest)
      },
      test("an empty wallet has an empty list") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          r      <- c.get("/api/tags")
        } yield assertTrue(r.status == Status.Ok, r.json == Json.Arr())
      },
      test("an entry matches through a posting tag") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          a      <- entry(c, w, entryTags = List("trip=lviv"))
          b      <- entry(c, w, to = List("trip=lviv"))
          other  <- entry(c, w)
          r      <- c.get("/api/entries?tag=trip%3Dlviv")
        } yield assertTrue(ids(r).toSet == Set(id(a), id(b)), !ids(r).contains(id(other)))
      },
      test("a key alone matches any value") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          a      <- entry(c, w, entryTags = List("trip=lviv"))
          b      <- entry(c, w, to = List("trip=odesa"))
          _      <- entry(c, w, entryTags = List("other=lviv"))
          r      <- c.get("/api/entries?tag=trip")
          wrong  <- c.get("/api/entries?tag=trip%3Dkyiv")
          spaced <- c.get("/api/entries?tag=%20trip%20%3D%20lviv%20")
        } yield assertTrue(ids(r).toSet == Set(id(a), id(b)), ids(wrong).isEmpty, ids(spaced) == List(id(a)))
      },
      test("filtered pages hold the matching entries newest first, each exactly once") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          base = Instant.parse("2026-03-01T00:00:00Z")
          made <- ZIO.foreach((0 until 90).toList) { n =>
            val at = base.plusSeconds(60L * n).toString
            if (n % 2 == 0) entry(c, w, at, if (n % 4 == 0) List("trip=lviv") else Nil, to = if (n % 4 == 2) List("trip=lviv") else Nil)
            else entry(c, w, at)
          }
          matching = made.zipWithIndex.collect { case (r, n) if n % 2 == 0 => id(r) }.reverse
          pages <- ZIO.iterate((List.empty[TestResponse], Option("")))(_._2.isDefined) { (seen, cursor) =>
            val query = cursor.filter(_.nonEmpty).fold("")(k => s"&cursor=$k")
            c.get(s"/api/entries?tag=trip%3Dlviv&limit=20$query").map(r => (seen :+ r, r.str("next")))
          }
          back <- c.get(s"/api/entries?tag=trip%3Dlviv&limit=20&cursor=${pages._1.last.str("prev").get}")
        } yield assertTrue(
          pages._1.flatMap(ids) == matching,
          matching.size == 45,
          ids(back) == ids(pages._1(pages._1.size - 2))
        )
      },
      test("the register balance ignores the filter") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          _      <- c.post(
            "/api/entries",
            s"""{"datetime":"2026-03-01T10:00:00Z","tags":[],"postings":[${posting(w.mono, w.uah, "5000")},${posting(
                w.cash,
                w.uah,
                "-5000"
              )}]}"""
          )
          _          <- entry(c, w, at = "2026-03-10T10:00:00Z", entryTags = List("trip=lviv"))
          _          <- entry(c, w, at = "2026-03-12T10:00:00Z")
          r          <- c.get(s"/api/accounts/${w.mono}/postings?tag=trip")
          viaPosting <- entry(c, w, at = "2026-03-13T10:00:00Z", from = List("trip=odesa"))
          byPosting  <- c.get(s"/api/accounts/${w.mono}/postings?tag=trip%3Dodesa")
          all        <- c.get(s"/api/accounts/${w.mono}/postings")
        } yield assertTrue(
          amounts(r, "amount") == List(BigDecimal(-1)),
          amounts(r, "balance") == List(BigDecimal(4999)),
          amounts(byPosting, "balance") == List(BigDecimal(4997)),
          objects(r.at("items")).head.get("entryTags") == Some(Json.Arr(Json.Obj("key" -> Json.Str("trip"), "value" -> Json.Str("lviv")))),
          objects(r.at("items")).head.get("tags") == Some(Json.Arr()),
          objects(byPosting.at("items")).head.get("entryTags") == Some(Json.Arr()),
          objects(byPosting.at("items")).head.get("tags") == Some(Json.Arr(Json.Obj("key" -> Json.Str("trip"), "value" -> Json.Str("odesa")))),
          objects(byPosting.at("items")).flatMap(field(_, "entry")) == List(id(viaPosting)),
          amounts(all, "balance") == List(BigDecimal(4997), BigDecimal(4998), BigDecimal(4999), BigDecimal(5000))
        )
      },
      test("the tag and asset filters work together on the register") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          usd    <- c.post("/api/assets", """{"type":"Fiat","ticker":"USD","name":"USD","identifiers":[]}""").map(id)
          _      <- entry(c, w, entryTags = List("trip=lviv"))
          _      <- c.post(
            "/api/entries",
            s"""{"datetime":"2026-03-11T10:00:00Z","tags":${tags("trip=lviv")},"postings":[${posting(
                w.mono,
                usd,
                "-5"
              )},${posting(
                w.cash,
                usd,
                "5"
              )}]}"""
          )
          both    <- c.get(s"/api/accounts/${w.mono}/postings?tag=trip&asset=$usd")
          uah     <- c.get(s"/api/accounts/${w.mono}/postings?tag=trip&asset=${w.uah}")
          nomatch <- c.get(s"/api/accounts/${w.mono}/postings?tag=trip%3Dx&asset=$usd")
        } yield assertTrue(
          amounts(both, "amount") == List(BigDecimal(-5)),
          amounts(uah, "amount") == List(BigDecimal(-1)),
          nomatch.status == Status.Ok,
          ids(nomatch).isEmpty
        )
      },
      test("a tag without a key, or a blank or too long one, is a bad request on both lists") {
        for {
          routes <- TestApp.routes()
          c      <- member(routes, "alice")
          w      <- world(c)
          list   <- c.get("/api/entries?tag=%3Dmono")
          reg    <- c.get(s"/api/accounts/${w.mono}/postings?tag=%3Dmono")
          blank  <- c.get("/api/entries?tag=%20")
          long   <- c.get(s"/api/entries?tag=${"k" * 51}")
          longV  <- c.get(s"/api/entries?tag=k%3D${"v" * 51}")
        } yield assertTrue(
          list.status == Status.BadRequest,
          list.str("error").contains("ValidationFailed"),
          violated(list).map(_._1) == List("tag"),
          list.body.contains("required"),
          reg.status == Status.BadRequest,
          violated(reg).map(_._1) == List("tag"),
          violated(blank).map(_._1) == List("tag"),
          violated(long).map(_._1) == List("tag"),
          violated(longV).map(_._1) == List("tag")
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
