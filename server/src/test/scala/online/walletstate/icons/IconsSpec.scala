package online.walletstate.icons

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.Base64

object IconsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def strings(j: Option[Json]): List[String] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case Json.Str(s) => s }
    case _                  => Nil
  }

  private def ids(r: TestResponse): List[String] = objects(Some(r.json)).flatMap(field(_, "id"))

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  // A PNG-looking file; `n` makes the pictures differ.
  private def png(n: Int): Array[Byte] =
    Array(0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a).map(_.toByte) ++ BigInt(n).toByteArray ++ Array.fill(16)(7.toByte)

  private def jpeg: Array[Byte] = Array(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3).map(_.toByte)

  private val evilSvg: Array[Byte] =
    """<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>""".getBytes(StandardCharsets.UTF_8)

  private def sha256(b: Array[Byte]): String = MessageDigest.getInstance("SHA-256").digest(b).map(x => f"${x & 0xff}%02x").mkString

  private def uploadBody(contentType: String, bytes: Array[Byte], purposes: List[String], keywords: List[String]): String =
    s"""{"contentType":"$contentType","content":"${Base64.getEncoder.encodeToString(bytes)}","purposes":${quoted(purposes)},"keywords":${quoted(
        keywords
      )}}"""

  private def upload(c: TestApp.Caller, bytes: Array[Byte], purposes: List[String] = Nil, keywords: List[String] = Nil, tpe: String = "image/png") =
    c.post("/api/icons", uploadBody(tpe, bytes, purposes, keywords))

  private def uploadGlobal(c: TestApp.Caller, bytes: Array[Byte], purposes: List[String] = Nil, keywords: List[String] = Nil) =
    c.post("/api/admin/icons", uploadBody("image/png", bytes, purposes, keywords))

  private def editBody(purposes: List[String], keywords: List[String]) = s"""{"purposes":${quoted(purposes)},"keywords":${quoted(keywords)}}"""

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def admin(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")
    } yield c

  private def fixture = TestApp.routes()

  private def seed(wallet: String, n: Int, bytes: String = "\\x01") =
    s"""INSERT INTO icons (wallet_id, id, content_type, content, created_at)
       |SELECT $wallet, md5(g::text) || md5(g::text || 'x'), 'image/png', '$bytes'::bytea, now() FROM generate_series(1, $n) g""".stripMargin

  private def account(c: TestApp.Caller, name: String, icon: Option[String]) = {
    val i = icon.fold("")(i => s""","icon":"$i"""")
    c.post("/api/accounts", s"""{"type":"Asset","name":"$name","supportedAssets":[],"tags":[]$i}""")
  }

  private def subject(c: TestApp.Caller, name: String, icon: Option[String]) = {
    val i = icon.fold("")(i => s""","icon":"$i"""")
    c.post("/api/subjects", s"""{"name":"$name","tags":[]$i}""")
  }

  private val Unknown = "f" * 64

  def spec =
    (suite("Icons")(
      suite("wallet icons")(
        test("a new picture is stored under the hash of its bytes") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            r      <- upload(c, png(1), purposes = List("Accounts"), keywords = List("Банк", "картка"))
            listed <- c.get("/api/icons")
            count  <- TestSql.count("icons")
          } yield assertTrue(
            r.status == Status.Created,
            id(r) == sha256(png(1)),
            r.str("scope").contains("Wallet"),
            r.str("contentType").contains("image/png"),
            strings(r.at("purposes")) == List("Accounts"),
            strings(r.at("keywords")) == List("Банк", "картка"),
            r.at("walletId").isEmpty,
            ids(listed) == List(id(r)),
            count == 1
          )
        },
        test("invalid fields are reported together and nothing is stored") {
          val body = """{"contentType":"image/gif","content":"not base64!","purposes":["Accounts","Accounts"],"keywords":["банк","Банк"]}"""
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            r      <- c.post("/api/icons", body)
            count  <- TestSql.count("icons")
          } yield assertTrue(
            r.status == Status.BadRequest,
            r.str("error").contains("ValidationFailed"),
            violated(r) == List("contentType", "content", "purposes[1]", "keywords[1]"),
            count == 0
          )
        },
        test("bytes that do not match the declared type are refused") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            r      <- upload(c, jpeg)
            big    <- upload(c, png(2) ++ Array.fill(102400)(0.toByte))
            exact  <- upload(c, png(3) ++ Array.fill(102400 - png(3).length)(0.toByte))
          } yield assertTrue(
            r.status == Status.BadRequest,
            violated(r) == List("content"),
            violated(big) == List("content"),
            exact.status == Status.Created
          )
        },
        test("the same picture twice is stored once, with its first purposes") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            first  <- upload(c, png(1), purposes = List("Accounts"))
            again  <- upload(c, png(1), purposes = List("Assets"), keywords = List("інше"))
            count  <- TestSql.count("icons")
          } yield assertTrue(
            first.status == Status.Created,
            again.status == Status.Ok,
            id(again) == id(first),
            strings(again.at("purposes")) == List("Accounts"),
            strings(again.at("keywords")).isEmpty,
            count == 1
          )
        },
        test("a picture that is already global is returned as the global icon") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            g      <- uploadGlobal(a, png(1), purposes = List("Assets"))
            (c, _) <- member(routes, "alice")
            r      <- upload(c, png(1), purposes = List("Accounts"))
            own    <- TestSql.count("icons WHERE wallet_id IS NOT NULL")
          } yield assertTrue(r.status == Status.Ok, id(r) == id(g), r.str("scope").contains("Global"), own == 0)
        },
        test("a wallet holds at most 500 icons of its own") {
          for {
            routes  <- fixture
            (c, cw) <- member(routes, "alice")
            _       <- TestSql.execute(seed(cw, 500))
            full    <- upload(c, png(1))
            known   <- upload(c, png(1))
            count   <- TestSql.count("icons")
            (x, _)  <- member(routes, "bob")
            other   <- upload(x, png(1))
          } yield assertTrue(
            full.status == Status.Conflict,
            full.str("error").contains("IconLimitReached"),
            known.status == Status.Conflict,
            count == 500,
            other.status == Status.Created
          )
        },
        test("a new wallet lists the global icons, in upload order") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            g1     <- uploadGlobal(a, png(1))
            g2     <- uploadGlobal(a, png(2))
            (c, _) <- member(routes, "alice")
            mine   <- upload(c, png(3))
            listed <- c.get("/api/icons")
          } yield assertTrue(listed.status == Status.Ok, ids(listed) == List(id(g1), id(g2), id(mine)))
        },
        test("another wallet's icons are not listed") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            theirs <- upload(x, png(1))
            mine   <- upload(c, png(2))
            listed <- c.get("/api/icons")
          } yield assertTrue(ids(listed) == List(id(mine)), !ids(listed).contains(id(theirs)))
        },
        test("the content is served with its type, its bytes and the caching and security headers") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            made   <- upload(c, jpeg, tpe = "image/jpeg")
            r      <- c.get(s"/api/icons/${id(made)}", Headers(Header.Custom("accept", "image/png,image/*;q=0.8,*/*;q=0.5")))
          } yield assertTrue(
            r.status == Status.Ok,
            r.headers.get("content-type").exists(_.startsWith("image/jpeg")),
            r.bytes.toArray.toList == jpeg.toList,
            r.headers.get("cache-control").contains("private, max-age=31536000, immutable"),
            r.headers.get("x-content-type-options").contains("nosniff"),
            r.headers.get("content-security-policy").exists(h => h.contains("default-src 'none'") && h.contains("sandbox"))
          )
        },
        test("an SVG with a script is served as an image under the sandboxing policy") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            made   <- upload(c, evilSvg, tpe = "image/svg+xml")
            r      <- c.get(s"/api/icons/${id(made)}")
          } yield assertTrue(
            made.status == Status.Created,
            r.headers.get("content-type").exists(_.startsWith("image/svg+xml")),
            r.headers.get("content-security-policy").exists(h => h.contains("default-src 'none'") && h.contains("sandbox")),
            r.headers.get("x-content-type-options").contains("nosniff")
          )
        },
        test("the content of another wallet's icon or an unknown id is the same not found") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            theirs <- upload(x, png(1))
            r      <- c.get(s"/api/icons/${id(theirs)}")
            none   <- c.get(s"/api/icons/$Unknown")
            bad    <- c.get("/api/icons/not-a-hash")
          } yield assertTrue(
            r.status == Status.NotFound,
            r.str("error").contains("IconNotFound"),
            none.status == Status.NotFound,
            none.str("error").contains("IconNotFound"),
            r.str("details", "id").isDefined,
            bad.status == Status.BadRequest
          )
        },
        test("a member edits the keywords and purposes of a wallet icon") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            made   <- upload(c, png(1))
            r      <- c.put(s"/api/icons/${id(made)}", editBody(List("Accounts"), List("монобанк", "картка")))
            listed <- c.get("/api/icons")
            bad    <- c.put(s"/api/icons/${id(made)}", editBody(List("Accounts", "Accounts"), Nil))
          } yield assertTrue(
            r.status == Status.Ok,
            id(r) == id(made),
            strings(r.at("keywords")) == List("монобанк", "картка"),
            objects(Some(listed.json)).flatMap(o => strings(o.get("keywords"))) == List("монобанк", "картка"),
            bad.status == Status.BadRequest,
            violated(bad) == List("purposes[1]")
          )
        },
        test("a global icon, an unknown icon and another wallet's icon cannot be edited through the wallet route") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            g      <- uploadGlobal(a, png(1), purposes = List("Assets"))
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            theirs <- upload(x, png(2))
            onG    <- c.put(s"/api/icons/${id(g)}", editBody(List("Accounts"), List("x")))
            onX    <- c.put(s"/api/icons/${id(theirs)}", editBody(List("Accounts"), List("x")))
            none   <- c.put(s"/api/icons/$Unknown", editBody(Nil, Nil))
            after  <- c.get("/api/icons")
          } yield assertTrue(
            onG.status == Status.NotFound,
            onG.str("error").contains("IconNotFound"),
            onX.status == Status.NotFound,
            none.status == Status.NotFound,
            objects(Some(after.json)).flatMap(o => strings(o.get("purposes"))) == List("Assets")
          )
        }
      ),
      suite("global icons")(
        test("a global icon is visible to every wallet") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            g      <- uploadGlobal(a, png(1), purposes = List("Assets"), keywords = List("біткоїн"))
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            inA    <- c.get("/api/icons")
            inB    <- x.get("/api/icons")
            bytes  <- x.get(s"/api/icons/${id(g)}")
            listed <- a.get("/api/admin/icons")
          } yield assertTrue(
            g.status == Status.Created,
            g.str("scope").contains("Global"),
            ids(inA) == List(id(g)),
            ids(inB) == List(id(g)),
            bytes.bytes.toArray.toList == png(1).toList,
            ids(listed) == List(id(g))
          )
        },
        test("the same picture uploaded again returns the existing global icon") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            first  <- uploadGlobal(a, png(1), purposes = List("Assets"))
            again  <- uploadGlobal(a, png(1), purposes = List("Accounts"))
            count  <- TestSql.count("icons")
          } yield assertTrue(again.status == Status.Ok, id(again) == id(first), strings(again.at("purposes")) == List("Assets"), count == 1)
        },
        test("an administrator changes purposes and keywords, and the wallets' lists show them") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            g      <- uploadGlobal(a, png(1), purposes = List("Assets"))
            r      <- a.put(s"/api/admin/icons/${id(g)}", editBody(List("Assets", "Subjects"), List("біткоїн", "btc")))
            (c, _) <- member(routes, "alice")
            listed <- c.get("/api/icons")
          } yield assertTrue(
            r.status == Status.Ok,
            strings(r.at("purposes")) == List("Assets", "Subjects"),
            strings(r.at("keywords")) == List("біткоїн", "btc"),
            objects(Some(listed.json)).flatMap(o => strings(o.get("keywords"))) == List("біткоїн", "btc")
          )
        },
        test("a wallet icon's id is not found through the admin routes") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            (c, _) <- member(routes, "alice")
            mine   <- upload(c, png(1))
            edit   <- a.put(s"/api/admin/icons/${id(mine)}", editBody(List("Assets"), Nil))
            read   <- a.get(s"/api/admin/icons/${id(mine)}")
            listed <- a.get("/api/admin/icons")
          } yield assertTrue(
            edit.status == Status.NotFound,
            edit.str("error").contains("IconNotFound"),
            read.status == Status.NotFound,
            ids(listed).isEmpty
          )
        },
        test("the admin content route serves a global icon like the wallet route") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            g      <- uploadGlobal(a, png(1))
            r      <- a.get(s"/api/admin/icons/${id(g)}")
          } yield assertTrue(
            r.status == Status.Ok,
            r.headers.get("content-type").exists(_.startsWith("image/png")),
            r.bytes.toArray.toList == png(1).toList,
            r.headers.get("cache-control").contains("private, max-age=31536000, immutable")
          )
        },
        test("a member without the Admin role gets 403") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            post   <- uploadGlobal(c, png(1))
            list   <- c.get("/api/admin/icons")
            put    <- c.put(s"/api/admin/icons/$Unknown", editBody(Nil, Nil))
            count  <- TestSql.count("icons")
          } yield assertTrue(
            post.status == Status.Forbidden,
            list.status == Status.Forbidden,
            put.status == Status.Forbidden,
            count == 0
          )
        },
        test("there are at most 1000 global icons") {
          for {
            routes <- fixture
            a      <- admin(routes, "root")
            _      <- TestSql.execute(seed("NULL", 1000))
            full   <- uploadGlobal(a, png(1))
            known  <- TestSql.execute(s"UPDATE icons SET id = '${sha256(png(2))}' WHERE id = md5('1') || md5('1x')") *> uploadGlobal(a, png(2))
            count  <- TestSql.count("icons")
          } yield assertTrue(
            full.status == Status.Conflict,
            full.str("error").contains("IconLimitReached"),
            known.status == Status.Ok,
            count == 1000
          )
        }
      ),
      suite("isolation")(
        test("a wallet transaction reads only its own rows and the global ones") {
          for {
            routes  <- fixture
            a       <- admin(routes, "root")
            g       <- uploadGlobal(a, png(1))
            (c, cw) <- member(routes, "alice")
            (x, _)  <- member(routes, "bob")
            mine    <- upload(c, png(2))
            theirs  <- upload(x, png(3))
            seen    <- TestSql.asApp(Map("app.wallet_id" -> cw))("SELECT id FROM icons ORDER BY created_at, id")
            nobody  <- TestSql.asApp(Map.empty)("SELECT id FROM icons")
          } yield assertTrue(
            seen.toSet == Set(id(g), id(mine)),
            !seen.contains(id(theirs)),
            nobody == List(id(g))
          )
        },
        test("a wallet transaction cannot write a global row or another wallet's row") {
          for {
            routes  <- fixture
            (_, cw) <- member(routes, "alice")
            (_, xw) <- member(routes, "bob")
            app = Map("app.wallet_id" -> cw)
            row = (wallet: String) =>
              s"INSERT INTO icons (wallet_id, id, content_type, content, created_at) VALUES ($wallet, '${"a" * 64}', 'image/png', '\\x01', now()) RETURNING id"
            global <- TestSql.asApp(app)(row("NULL")).either
            other  <- TestSql.asApp(app)(row(xw)).either
            own    <- TestSql.asApp(app)(row(cw)).either
            system <- TestSql.asApp(Map.empty)(row("NULL")).either
          } yield assertTrue(global.isLeft, other.isLeft, own.isRight, system.isRight)
        },
        test("the same id may exist once globally and once per wallet, but not twice in one scope") {
          for {
            routes  <- fixture
            (_, cw) <- member(routes, "alice")
            (_, xw) <- member(routes, "bob")
            row = (wallet: String) =>
              s"INSERT INTO icons (wallet_id, id, content_type, content, created_at) VALUES ($wallet, '${"b" * 64}', 'image/png', '\\x01', now())"
            _         <- TestSql.execute(row("NULL"))
            _         <- TestSql.execute(row(cw))
            _         <- TestSql.execute(row(xw))
            dupGlobal <- TestSql.execute(row("NULL")).either
            dupOwn    <- TestSql.execute(row(cw)).either
            count     <- TestSql.count("icons")
          } yield assertTrue(dupGlobal.isLeft, dupOwn.isLeft, count == 3)
        }
      ),
      suite("references")(
        test("an account with an unknown icon is not created") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            r      <- account(c, "Mono", Some(Unknown))
            count  <- TestSql.count("accounts WHERE role IS NULL")
          } yield assertTrue(
            r.status == Status.NotFound,
            r.str("error").contains("IconNotFound"),
            r.str("details", "id").contains(Unknown),
            count == 0
          )
        },
        test("an account with another wallet's icon is not created") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            (x, _) <- member(routes, "bob")
            theirs <- upload(x, png(1))
            r      <- account(c, "Mono", Some(id(theirs)))
          } yield assertTrue(r.status == Status.NotFound, r.str("error").contains("IconNotFound"))
        },
        test("a malformed icon is still a validation error") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            r      <- account(c, "Mono", Some("bank"))
            s      <- subject(c, "Квартира", Some("bank"))
          } yield assertTrue(r.status == Status.BadRequest, violated(r) == List("icon"), s.status == Status.BadRequest, violated(s) == List("icon"))
        },
        test("an account takes a wallet icon or a global icon, and changes or clears it") {
          for {
            routes  <- fixture
            a       <- admin(routes, "root")
            g       <- uploadGlobal(a, png(1))
            (c, _)  <- member(routes, "alice")
            mine    <- upload(c, png(2))
            made    <- account(c, "Mono", Some(id(mine)))
            moved   <- c.put(s"/api/accounts/${id(made)}", s"""{"name":"Mono","supportedAssets":[],"icon":"${id(g)}","tags":[]}""")
            unknown <- c.put(s"/api/accounts/${id(made)}", s"""{"name":"Mono","supportedAssets":[],"icon":"$Unknown","tags":[]}""")
            cleared <- c.put(s"/api/accounts/${id(made)}", """{"name":"Mono","supportedAssets":[],"tags":[]}""")
          } yield assertTrue(
            made.status == Status.Created,
            made.str("icon").contains(id(mine)),
            moved.str("icon").contains(id(g)),
            unknown.status == Status.NotFound,
            unknown.str("error").contains("IconNotFound"),
            cleared.status == Status.Ok,
            cleared.at("icon").contains(Json.Null)
          )
        },
        test("a wallet asset update with an unknown icon changes nothing") {
          for {
            routes <- fixture
            (c, _) <- member(routes, "alice")
            asset  <- c.post("/api/assets", """{"type":"Fiat","ticker":"UAH","name":"Гривня","identifiers":[]}""")
            mine   <- upload(c, png(1))
            bad    <- c.put(s"/api/wallet-assets/${id(asset)}", s"""{"icon":"$Unknown"}""")
            ok     <- c.put(s"/api/wallet-assets/${id(asset)}", s"""{"icon":"${id(mine)}"}""")
            after  <- c.put(s"/api/wallet-assets/${id(asset)}", """{"displayName":"Гривня"}""")
          } yield assertTrue(
            bad.status == Status.NotFound,
            bad.str("error").contains("IconNotFound"),
            ok.status == Status.Ok,
            ok.str("icon").contains(id(mine)),
            after.at("icon").contains(Json.Null)
          )
        },
        test("a subject takes an icon, keeps it on rename and changes it") {
          for {
            routes  <- fixture
            (c, _)  <- member(routes, "alice")
            first   <- upload(c, png(1))
            second  <- upload(c, png(2))
            unknown <- subject(c, "Невідомий", Some(Unknown))
            made    <- subject(c, "Квартира", Some(id(first)))
            renamed <- c.put(s"/api/subjects/${id(made)}", s"""{"name":"Квартира 2","icon":"${id(first)}","tags":[]}""")
            changed <- c.put(s"/api/subjects/${id(made)}", s"""{"name":"Квартира 2","icon":"${id(second)}","tags":[]}""")
            bad     <- c.put(s"/api/subjects/${id(made)}", s"""{"name":"Квартира 2","icon":"$Unknown","tags":[]}""")
            listed  <- c.get("/api/subjects")
            count   <- TestSql.count("subjects")
          } yield assertTrue(
            unknown.status == Status.NotFound,
            unknown.str("error").contains("IconNotFound"),
            made.status == Status.Created,
            made.str("icon").contains(id(first)),
            renamed.str("icon").contains(id(first)),
            changed.str("icon").contains(id(second)),
            bad.status == Status.NotFound,
            objects(Some(listed.json)).flatMap(field(_, "icon")) == List(id(second)),
            count == 1
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
