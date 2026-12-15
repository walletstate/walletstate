package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object SubjectsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  private def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  private def names(r: TestResponse): List[String] = objects(Some(r.json)).flatMap(field(_, "name"))

  private def namesIn(r: TestResponse, folder: Option[String]): List[String] =
    objects(Some(r.json)).filter(field(_, "folder") == folder).flatMap(field(_, "name"))

  private def idxsIn(r: TestResponse, folder: Option[String]): List[Int] =
    objects(Some(r.json)).filter(field(_, "folder") == folder).flatMap(_.get("idx").collect { case Json.Num(n) => n.intValue })

  private def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private def folder(c: TestApp.Caller, name: String, kind: String = "Subjects") =
    c.post("/api/folders", s"""{"kind":"$kind","name":"$name"}""")

  private def asset(c: TestApp.Caller, ticker: String) =
    c.post("/api/assets", s"""{"type":"Fiat","ticker":"$ticker","name":"$ticker","identifiers":[]}""")

  private def account(c: TestApp.Caller, tpe: String, name: String, assets: List[String] = Nil) =
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""")

  private def assetLink(a: String)   = s"""{"type":"Asset","asset":"$a"}"""
  private def accountLink(a: String) = s"""{"type":"Account","account":"$a"}"""

  private def create(c: TestApp.Caller, name: String, in: Option[String] = None, link: Option[String] = None, tags: String = "[]") = {
    val f = in.fold("")(f => s""","folder":"$f"""")
    val l = link.fold("")(l => s""","link":$l""")
    c.post("/api/subjects", s"""{"name":"$name"$f$l,"tags":$tags}""")
  }

  private def update(c: TestApp.Caller, subject: String, name: String, link: Option[String] = None, tags: String = "[]") = {
    val l = link.fold("")(l => s""","link":$l""")
    c.put(s"/api/subjects/$subject", s"""{"name":"$name"$l,"tags":$tags}""")
  }

  private def move(c: TestApp.Caller, subject: String, to: Option[String], index: Int) =
    c.post(s"/api/subjects/$subject/move", s"""{"folder":${to.fold("null")(f => s"\"$f\"")},"index":$index}""")

  private def list(c: TestApp.Caller) = c.get("/api/subjects")

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def fixture = TestApp.routes()

  private def insertSubject(wallet: String, n: Long, name: String, idx: Int, folder: String = "NULL") =
    s"INSERT INTO subjects (wallet_id, id, folder_id, name, idx, is_active) VALUES ($wallet, $n, $folder, '$name', $idx, true)"

  // The wallet's accounts and an asset, for entries and reports.
  private final case class World(uah: String, deposit: String, interest: String, fees: String)

  private def world(c: TestApp.Caller): Task[World] =
    for {
      uah      <- asset(c, "UAH").map(id)
      fees     <- account(c, "Expense", "Комісії").map(id)
      interest <- account(c, "Income", "Відсотки").map(id)
      deposit  <- account(c, "Asset", "Deposit Mar", List(uah)).map(id)
    } yield World(uah, deposit, interest, fees)

  private def entry(c: TestApp.Caller, at: String, postings: List[(String, String, String, Option[String])]) = {
    val ps = postings
      .map { (account, asset, amount, subject) =>
        val s = subject.fold("")(s => s""","subject":"$s"""")
        s"""{"account":"$account","asset":"$asset","amount":"$amount"$s,"tags":[]}"""
      }
      .mkString(",")
    c.post("/api/entries", s"""{"datetime":"$at","tags":[],"postings":[$ps]}""")
  }

  // An income on the deposit with the subject on the category posting.
  private def interest(c: TestApp.Caller, w: World, subject: String, at: String, amount: String) =
    entry(c, at, List((w.interest, w.uah, s"-$amount", Some(subject)), (w.deposit, w.uah, amount, None)))

  private def fee(c: TestApp.Caller, w: World, subject: String, at: String, amount: String) =
    entry(c, at, List((w.deposit, w.uah, s"-$amount", None), (w.fees, w.uah, amount, Some(subject))))

  private def report(c: TestApp.Caller, subject: String, query: String) = c.get(s"/api/subjects/$subject/report?$query")

  // "period account asset amount" of every row
  private def rowsOf(r: TestResponse): List[String] =
    objects(r.at("rows")).map(o =>
      s"${field(o, "period").get} ${field(o, "account").get} ${field(o, "asset").get} ${BigDecimal(field(o, "amount").get).bigDecimal.toPlainString}"
    )

  private def globalAsset(n: Long, ticker: String): Task[String] =
    TestSql
      .execute(
        s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES ($n, 'Global', NULL, 'Fiat', '$ticker', '$ticker', true)"
      )
      .as(n.toString)

  def spec =
    (suite("Subjects")(
      test("invalid fields are reported together") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          bad    <- create(c, " ", tags = s"""[{"key":"k","value":"${"v" * 51}"},{"key":" k ","value":"2"}]""")
          long   <- create(c, "x" * 65)
          count  <- TestSql.count("subjects")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          bad.str("error").contains("ValidationFailed"),
          violated(bad).sorted == List("name", "tags[0].value", "tags[1].key"),
          violated(long) == List("name"),
          count == 0
        )
      },
      test("name is trimmed and unique case-insensitively, retired subjects included") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          first   <- create(c, "  Квартира на Подолі  ")
          again   <- create(c, "квартира на подолі")
          _       <- c.post(s"/api/subjects/${id(first)}/retire")
          retired <- create(c, "КВАРТИРА НА ПОДОЛІ")
          other   <- create(c, "Авто")
          clash   <- update(c, id(other), "квартира на подолі")
          same    <- update(c, id(first), "КВАРТИРА НА ПОДОЛІ")
          count   <- TestSql.count("subjects")
        } yield assertTrue(
          first.status == Status.Created,
          first.str("name").contains("Квартира на Подолі"),
          again.status == Status.Conflict,
          again.str("error").contains("SubjectNameTaken"),
          retired.str("error").contains("SubjectNameTaken"),
          clash.str("error").contains("SubjectNameTaken"),
          same.status == Status.Ok,
          count == 2
        )
      },
      test("member creates a linked subject in a folder, last of its folder, with sorted tags") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          dir    <- folder(c, "Депозити")
          uah    <- asset(c, "UAH")
          dep    <- account(c, "Asset", "Deposit Mar")
          _      <- create(c, "Mono квітень", Some(id(dir)))
          r      <- create(c, "Mono березень", Some(id(dir)), Some(accountLink(id(dep))), """[{"key":"z","value":"1"},{"key":"a","value":"2"}]""")
          bond   <- create(c, "ОВДП", link = Some(assetLink(id(uah))))
        } yield assertTrue(
          r.status == Status.Created,
          r.str("folder").contains(id(dir)),
          r.at("idx").contains(Json.Num(1)),
          r.at("isActive").contains(Json.Bool(true)),
          r.at("link").exists(_.toString.contains(id(dep))),
          r.str("link", "type").contains("Account"),
          r.str("link", "account").contains(id(dep)),
          r.at("tags").exists(_.toString == """[{"key":"a","value":"2"},{"key":"z","value":"1"}]"""),
          !r.body.contains("walletId"),
          bond.str("link", "type").contains("Asset"),
          bond.str("link", "asset").contains(id(uah)),
          bond.at("idx").contains(Json.Num(0))
        )
      },
      test("a link must be an active asset of the wallet or an active user account of the wallet") {
        for {
          routes   <- fixture
          (c, _)   <- member(routes, "alice")
          (x, _)   <- member(routes, "bob")
          mine     <- asset(c, "UAH")
          gbp      <- asset(c, "GBP")
          theirs   <- asset(x, "XXX")
          _        <- c.post(s"/api/wallet-assets/${id(gbp)}/disable")
          dep      <- account(c, "Asset", "Deposit")
          old      <- account(c, "Asset", "Old")
          _        <- c.post(s"/api/accounts/${id(old)}/retire")
          alien    <- account(x, "Asset", "Чужий")
          sys      <- c.get("/api/accounts").map(r => objects(Some(r.json)).find(field(_, "role").contains("Conversion")).flatMap(field(_, "id")).get)
          alienAcc <- create(c, "A", link = Some(accountLink(id(alien))))
          alienAst <- create(c, "B", link = Some(assetLink(id(theirs))))
          off      <- create(c, "C", link = Some(assetLink(id(gbp))))
          retired  <- create(c, "D", link = Some(accountLink(id(old))))
          system   <- create(c, "E", link = Some(accountLink(sys)))
          unknown  <- create(c, "F", link = Some(accountLink("12345")))
          category <- account(c, "Expense", "Продукти")
          expense  <- create(c, "I", link = Some(accountLink(id(category))))
          okAsset  <- create(c, "G", link = Some(assetLink(id(mine))))
          okAcc    <- create(c, "H", link = Some(accountLink(id(dep))))
          count    <- TestSql.count("subjects")
        } yield assertTrue(
          List(alienAcc, unknown, retired, system, expense).forall(r =>
            r.status == Status.NotFound && r.str("error").contains("SubjectLinkNotFound")
          ),
          List(alienAst, off).forall(r => r.status == Status.NotFound && r.str("error").contains("SubjectLinkNotFound")),
          alienAcc.at("details", "field").contains(Json.Str("link.account")),
          alienAst.at("details", "field").contains(Json.Str("link.asset")),
          okAsset.status == Status.Created,
          okAcc.status == Status.Created,
          count == 2
        )
      },
      test("a kept link survives a disabled asset and a retired account, another subject cannot take it") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          uah    <- asset(c, "U992")
          dep    <- account(c, "Asset", "Deposit")
          bond   <- create(c, "ОВДП 238992", link = Some(assetLink(id(uah))))
          dsub   <- create(c, "Депозит", link = Some(accountLink(id(dep))))
          _      <- c.post(s"/api/wallet-assets/${id(uah)}/disable")
          _      <- c.post(s"/api/accounts/${id(dep)}/retire")
          kept   <- update(c, id(bond), "ОВДП 238992 нова", Some(assetLink(id(uah))))
          keptA  <- update(c, id(dsub), "Депозит 2", Some(accountLink(id(dep))))
          other  <- create(c, "Інше", link = Some(assetLink(id(uah))))
          taking <- update(c, id(dsub), "Депозит 2", Some(assetLink(id(uah))))
        } yield assertTrue(
          kept.status == Status.Ok,
          kept.str("name").contains("ОВДП 238992 нова"),
          kept.str("link", "asset").contains(id(uah)),
          keptA.status == Status.Ok,
          other.str("error").contains("SubjectLinkNotFound"),
          taking.str("error").contains("SubjectLinkNotFound")
        )
      },
      test("the subject limit is per wallet") {
        for {
          routes <- fixture
          (c, w) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          _      <- TestSql.execute(s"""INSERT INTO subjects (wallet_id, id, name, idx, is_active)
                                        |SELECT $w, 1000 + n, 'S' || n, n - 1, true FROM generate_series(1, 1000) AS n""".stripMargin)
          refused <- create(c, "Ще один")
          other   <- create(x, "Ще один")
        } yield assertTrue(
          refused.status == Status.Conflict,
          refused.str("error").contains("SubjectLimitReached"),
          other.status == Status.Created
        )
      },
      test("list is ordered by folder then position and shows only the wallet's subjects") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          dir     <- folder(c, "Депозити")
          _       <- create(x, "Дача")
          _       <- create(c, "Квартира")
          _       <- create(c, "Mono", Some(id(dir)))
          _       <- create(c, "Авто")
          retired <- create(c, "Старе", Some(id(dir)))
          _       <- c.post(s"/api/subjects/${id(retired)}/retire")
          r       <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          names(r) == List("Квартира", "Авто", "Mono", "Старе"),
          idxsIn(r, None) == List(0, 1),
          objects(Some(r.json)).find(field(_, "name").contains("Старе")).exists(_.get("isActive").contains(Json.Bool(false)))
        )
      },
      test("a folder of another kind or wallet is not found") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          banks  <- folder(c, "Банки", "Accounts")
          other  <- folder(x, "Чуже")
          subj   <- create(c, "Квартира")
          wrong  <- create(c, "A", Some(id(banks)))
          alien  <- create(c, "B", Some(id(other)))
          mv     <- move(c, id(subj), Some(id(banks)), 0)
          count  <- TestSql.count("subjects")
        } yield assertTrue(
          List(wrong, alien, mv).forall(r => r.status == Status.NotFound && r.str("error").contains("SubjectFolderNotFound")),
          count == 1
        )
      },
      test("subject folders are listed separately from the other trees") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          _      <- folder(c, "Депозити", "Subjects")
          _      <- folder(c, "Депозити", "Accounts")
          subj   <- c.get("/api/folders?kind=Subjects")
          acc    <- c.get("/api/folders?kind=Accounts")
        } yield assertTrue(
          objects(Some(subj.json)).flatMap(field(_, "kind")) == List("Subjects"),
          objects(Some(acc.json)).flatMap(field(_, "kind")) == List("Accounts")
        )
      },
      test("member edits a subject and removes its link") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          dir    <- folder(c, "Депозити")
          dep    <- account(c, "Asset", "Deposit")
          made   <- create(c, "Mono", Some(id(dir)), Some(accountLink(id(dep))))
          _      <- create(c, "Інше", Some(id(dir)))
          r      <- update(c, id(made), "Mono 2", tags = """[{"key":"k","value":"v"}]""")
          dupe   <- update(c, id(made), "інше")
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          r.str("name").contains("Mono 2"),
          r.at("link").forall(_ == Json.Null),
          r.str("folder").contains(id(dir)),
          r.at("idx").contains(Json.Num(0)),
          r.at("tags").exists(_.toString == """[{"key":"k","value":"v"}]"""),
          dupe.str("error").contains("SubjectNameTaken"),
          names(after) == List("Mono 2", "Інше")
        )
      },
      test("reorder within a folder renumbers it") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          dir    <- folder(c, "Депозити")
          _      <- create(c, "А", Some(id(dir)))
          _      <- create(c, "Б", Some(id(dir)))
          last   <- create(c, "В", Some(id(dir)))
          r      <- move(c, id(last), Some(id(dir)), 0)
          after  <- list(c)
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("idx").contains(Json.Num(0)),
          namesIn(after, Some(id(dir))) == List("В", "А", "Б"),
          idxsIn(after, Some(id(dir))) == List(0, 1, 2)
        )
      },
      test("move into another folder, past the end, and to the top level renumbers both folders") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          dep    <- folder(c, "Депозити")
          arch   <- folder(c, "Архів")
          march  <- create(c, "Mono березень", Some(id(dep)))
          _      <- create(c, "Mono квітень", Some(id(dep)))
          _      <- create(c, "Старе", Some(id(arch)))
          r      <- move(c, id(march), Some(id(arch)), 99)
          mid    <- list(c)
          top    <- move(c, id(march), None, 0)
          after  <- list(c)
          neg    <- move(c, id(march), None, -1)
        } yield assertTrue(
          r.status == Status.Ok,
          r.at("idx").contains(Json.Num(1)),
          namesIn(mid, Some(id(dep))) == List("Mono квітень"),
          idxsIn(mid, Some(id(dep))) == List(0),
          namesIn(mid, Some(id(arch))) == List("Старе", "Mono березень"),
          top.str("folder").isEmpty,
          namesIn(after, None) == List("Mono березень"),
          idxsIn(after, Some(id(arch))) == List(0),
          neg.status == Status.BadRequest,
          violated(neg) == List("index")
        )
      },
      test("another wallet's or an unknown subject is not found for every operation") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          alien   <- create(x, "Чуже")
          up      <- update(c, id(alien), "Hacked")
          mv      <- move(c, id(alien), None, 0)
          rt      <- c.post(s"/api/subjects/${id(alien)}/retire")
          re      <- c.post(s"/api/subjects/${id(alien)}/reactivate")
          rep     <- report(c, id(alien), "period=Month")
          unknown <- c.post("/api/subjects/1/retire")
          theirs  <- list(x)
        } yield assertTrue(
          List(up, mv, rt, re, rep, unknown).forall(r => r.status == Status.NotFound && r.str("error").contains("SubjectNotFound")),
          names(theirs) == List("Чуже")
        )
      },
      test("retire and reactivate keep folder and position; repeats are no-ops") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          dir    <- folder(c, "Депозити")
          _      <- create(c, "Mono", Some(id(dir)))
          auto   <- create(c, "Авто", Some(id(dir)))
          off    <- c.post(s"/api/subjects/${id(auto)}/retire")
          off2   <- c.post(s"/api/subjects/${id(auto)}/retire")
          on     <- c.post(s"/api/subjects/${id(auto)}/reactivate")
          on2    <- c.post(s"/api/subjects/${id(auto)}/reactivate")
        } yield assertTrue(
          off.at("isActive").contains(Json.Bool(false)),
          off2.status == Status.Ok,
          off2.at("isActive").contains(Json.Bool(false)),
          on.at("isActive").contains(Json.Bool(true)),
          on2.status == Status.Ok,
          List(off, off2, on, on2).forall(r => r.str("folder").contains(id(dir)) && r.at("idx").contains(Json.Num(1)))
        )
      },
      test("a folder holding a subject, even a retired one, cannot be deleted") {
        for {
          routes  <- fixture
          (c, _)  <- member(routes, "alice")
          dir     <- folder(c, "Архів")
          subj    <- create(c, "Старе", Some(id(dir)))
          full    <- c.delete(s"/api/folders/${id(dir)}")
          _       <- c.post(s"/api/subjects/${id(subj)}/retire")
          retired <- c.delete(s"/api/folders/${id(dir)}")
          _       <- move(c, id(subj), None, 0)
          empty   <- c.delete(s"/api/folders/${id(dir)}")
        } yield assertTrue(
          full.status == Status.Conflict,
          full.str("error").contains("FolderNotEmpty"),
          retired.str("error").contains("FolderNotEmpty"),
          empty.status == Status.NoContent
        )
      },
      test("endpoints answer 401 without a session; a malformed id is an invalid request") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          bad    <- c.post("/api/subjects/abc/retire")
          _      <- c.forget
          get    <- list(c)
          post   <- create(c, "A")
          rt     <- c.post("/api/subjects/1/retire")
          rep    <- report(c, "1", "period=Month")
        } yield assertTrue(
          bad.status == Status.BadRequest,
          get.status == Status.Unauthorized,
          post.status == Status.Unauthorized,
          rt.status == Status.Unauthorized,
          rep.status == Status.Unauthorized
        )
      },
      test("report by month and by year, range, zero sums and deleted entries") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          subj   <- create(c, "Депозит Mono березень")
          s = id(subj)
          _ <- interest(c, w, s, "2026-01-31T10:00:00Z", "150")
          _ <- interest(c, w, s, "2026-02-28T10:00:00Z", "157.41")
          _ <- fee(c, w, s, "2026-02-28T11:00:00Z", "10")
          // two fees in March that cancel out, and a deleted entry
          _       <- fee(c, w, s, "2026-03-05T10:00:00Z", "5")
          _       <- entry(c, "2026-03-06T10:00:00Z", List((w.fees, w.uah, "-5", Some(s)), (w.deposit, w.uah, "5", None)))
          deleted <- interest(c, w, s, "2026-04-01T10:00:00Z", "999")
          _       <- c.delete(s"/api/entries/${id(deleted)}?version=1")
          // another subject's postings do not count
          other <- create(c, "Інше")
          _     <- interest(c, w, id(other), "2026-02-10T10:00:00Z", "1")
          month <- report(c, s, "period=Month&from=2026-01-01&to=2026-12-31")
          all   <- report(c, s, "period=Month")
          year  <- report(c, s, "period=Year")
          feb   <- report(c, s, "period=Month&from=2026-02-01&to=2026-02-28")
          day   <- report(c, s, "period=Month&from=2026-02-28&to=2026-02-28")
          empty <- report(c, id(other), "period=Month&from=2027-01-01")
        } yield assertTrue(
          month.status == Status.Ok,
          rowsOf(month) == List(
            s"2026-01-01 ${w.interest} ${w.uah} -150",
            s"2026-02-01 ${w.fees} ${w.uah} 10",
            s"2026-02-01 ${w.interest} ${w.uah} -157.41"
          ),
          rowsOf(all) == rowsOf(month),
          rowsOf(year) == List(
            s"2026-01-01 ${w.fees} ${w.uah} 10",
            s"2026-01-01 ${w.interest} ${w.uah} -307.41"
          ),
          rowsOf(feb) == List(s"2026-02-01 ${w.fees} ${w.uah} 10", s"2026-02-01 ${w.interest} ${w.uah} -157.41"),
          rowsOf(day) == rowsOf(feb),
          rowsOf(empty).isEmpty
        )
      },
      test("the local date in the wallet's zone decides the period and the range") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          subj   <- create(c, "Квартира")
          s = id(subj)
          _     <- interest(c, w, s, "2026-01-31T22:30:00Z", "100")
          kyiv  <- report(c, s, "period=Month")
          from  <- report(c, s, "period=Month&from=2026-02-01")
          after <- report(c, s, "period=Month&from=2026-02-02")
          to    <- report(c, s, "period=Month&to=2026-01-31")
          _     <- c.setZone("Etc/UTC")
          utc   <- report(c, s, "period=Month")
          utcTo <- report(c, s, "period=Month&to=2026-01-31")
        } yield assertTrue(
          rowsOf(kyiv) == List(s"2026-02-01 ${w.interest} ${w.uah} -100"),
          rowsOf(utc) == List(s"2026-01-01 ${w.interest} ${w.uah} -100"),
          rowsOf(from).size == 1,
          rowsOf(after).isEmpty,
          rowsOf(to).isEmpty,
          rowsOf(utcTo).size == 1
        )
      },
      test("a retired subject keeps its report; a bad request is refused") {
        for {
          routes <- fixture
          (c, _) <- member(routes, "alice")
          w      <- world(c)
          subj   <- create(c, "Авто")
          s = id(subj)
          _      <- interest(c, w, s, "2026-02-10T10:00:00Z", "1")
          _      <- c.post(s"/api/subjects/$s/retire")
          ok     <- report(c, s, "period=Year")
          range  <- report(c, s, "period=Month&from=2026-03-01&to=2026-02-01")
          period <- report(c, s, "period=Week")
          date   <- report(c, s, "period=Month&from=yesterday&to=2026-13-01")
          none   <- report(c, s, "")
        } yield assertTrue(
          ok.status == Status.Ok,
          rowsOf(ok).size == 1,
          range.status == Status.BadRequest,
          violated(range) == List("to"),
          violated(period) == List("period"),
          violated(date) == List("from", "to"),
          none.status == Status.BadRequest
        )
      },
      test("the database refuses a link to an asset the wallet has not enabled, whoever else enabled it") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          mine    <- asset(c, "UAH").map(id)
          theirs  <- asset(x, "UAH").map(id)
          other   <- globalAsset(9001, "USD")
          _       <- x.post("/api/wallet-assets", s"""{"asset":"$other"}""")
          sub     <- create(c, "Mono").map(id)
          app  = Map("app.wallet_id" -> cw)
          link = (asset: String) => s"UPDATE subjects SET link_asset_id = $asset WHERE id = $sub"
          enabledElsewhere <- TestSql.refusal(app)(link(other))
          custom           <- TestSql.refusal(app)(link(theirs))
          unknown          <- TestSql.refusal(app)(link("12345"))
          fine             <- TestSql.refusal(app)(link(mine))
        } yield assertTrue(
          enabledElsewhere.contains(TestSql.foreignKey("subjects_wallet_id_link_asset_id_fkey")),
          custom.contains(TestSql.foreignKey("subjects_wallet_id_link_asset_id_fkey")),
          unknown.contains(TestSql.foreignKey("subjects_wallet_id_link_asset_id_fkey")),
          fine.isEmpty
        )
      },
      test("other wallets' subjects are invisible to SQL") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          _       <- create(c, "Моє")
          _       <- create(x, "Чуже")
          inW     <- TestSql.asApp(Map("app.wallet_id" -> cw))("SELECT name FROM subjects ORDER BY name")
          nobody  <- TestSql.asApp(Map.empty)("SELECT name FROM subjects")
        } yield assertTrue(inW == List("Моє"), nobody.isEmpty)
      },
      test("cross-wallet writes and deletes of subjects are refused") {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          _       <- create(c, "Моє")
          theirs  <- create(x, "Чуже")
          app = Map("app.wallet_id" -> cw)
          insert <- TestSql.asApp(app)(insertSubject(xw, 7, "X", 5) + " RETURNING id::text").either
          update <- TestSql.asApp(app)(s"UPDATE subjects SET name = 'Hacked' WHERE id = ${id(theirs)} RETURNING id::text")
          del    <- TestSql.asApp(app)(s"WITH d AS (DELETE FROM subjects WHERE id = ${id(theirs)} RETURNING id) SELECT count(*)::text FROM d")
          none   <- TestSql.asApp(Map.empty)(insertSubject(cw, 8, "X", 0) + " RETURNING id::text").either
          names  <- TestSql.strings("SELECT name FROM subjects ORDER BY name")
        } yield assertTrue(insert.isLeft, update.isEmpty, del == List("0"), none.isLeft, names == List("Моє", "Чуже"))
      },
      test(
        "the database refuses a folder of the wrong kind or wallet, a link to another wallet's account, and a posting on another wallet's subject"
      ) {
        for {
          routes  <- fixture
          (c, cw) <- member(routes, "alice")
          (x, xw) <- member(routes, "bob")
          banks   <- folder(c, "Банки", "Accounts")
          dir     <- folder(c, "Депозити")
          theirs  <- folder(x, "Чуже")
          w       <- world(c)
          alien   <- account(x, "Asset", "Чужий")
          sub     <- create(c, "Mono", Some(id(dir)))
          xsub    <- create(x, "Чуже")
          made    <- entry(c, "2026-03-10T10:00:00Z", List((w.interest, w.uah, "-1", None), (w.deposit, w.uah, "1", None)))
          kind    <- TestSql.execute(insertSubject(cw, 7, "A", 0, id(banks))).either
          wallet  <- TestSql.execute(insertSubject(cw, 8, "B", 0, id(theirs))).either
          fine    <- TestSql.execute(insertSubject(cw, 9, "C", 0, id(dir))).either
          link    <- TestSql.execute(s"UPDATE subjects SET link_account_id = ${id(alien)} WHERE id = ${id(sub)}").either
          both    <- TestSql.execute(s"UPDATE subjects SET link_account_id = ${w.deposit}, link_asset_id = ${w.uah} WHERE id = ${id(sub)}").either
          del     <- TestSql.execute(s"DELETE FROM folders WHERE id = ${id(dir)}").either
          posting <- TestSql
            .execute(
              s"INSERT INTO postings (wallet_id, entry_id, idx, datetime, account_id, asset_id, amount, subject_id) SELECT wallet_id, entry_id, 5, datetime, account_id, asset_id, 1, ${id(xsub)} FROM postings WHERE entry_id = ${id(made)} AND idx = 0"
            )
            .either
          own <- TestSql
            .execute(
              s"INSERT INTO postings (wallet_id, entry_id, idx, datetime, account_id, asset_id, amount, subject_id) SELECT wallet_id, entry_id, 5, datetime, account_id, asset_id, 1, ${id(sub)} FROM postings WHERE entry_id = ${id(made)} AND idx = 0"
            )
            .either
        } yield assertTrue(
          kind.isLeft,
          wallet.isLeft,
          fine.isRight,
          link.isLeft,
          both.isLeft,
          del.isLeft,
          posting.isLeft,
          own.isRight,
          xw.nonEmpty
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
