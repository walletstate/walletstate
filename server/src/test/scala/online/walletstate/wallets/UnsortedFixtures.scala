package online.walletstate.wallets

import online.walletstate.testkit.{TestApp, TestResponse}
import zio.*
import zio.http.*
import zio.json.ast.Json

/** A wallet with two cards, a third bank, a category and the system accounts, and the calls the unsorted specs share. */
object UnsortedFixtures {

  def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  def dec(s: String): BigDecimal = BigDecimal(s)

  def plain(d: BigDecimal): String = d.bigDecimal.stripTrailingZeros.toPlainString

  def versionOf(r: TestResponse): Int = r.at("version").collect { case Json.Num(n) => n.intValue }.getOrElse(throw new IllegalStateException(r.body))

  final case class World(
      wallet: String,
      uah: String,
      usd: String,
      black: String,
      white: String,
      privat: String,
      groceries: String,
      fees: String,
      unsorted: String
  )

  def member(routes: Routes[Any, Response], username: String): Task[(TestApp.Caller, World)] =
    for {
      c     <- TestApp.caller(routes)
      _     <- c.register(username)
      w     <- c.createWallet(s"Гаманець $username")
      world <- world(c, id(w))
    } yield (c, world)

  def world(c: TestApp.Caller, wallet: String): Task[World] = {
    def asset(t: String) = c.post("/api/assets", s"""{"type":"Fiat","ticker":"$t","name":"$t","identifiers":[]}""").map(id)
    def account(tpe: String, name: String, assets: List[String] = Nil) =
      c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""").map(id)
    for {
      uah    <- asset("UAH")
      usd    <- asset("USD")
      black  <- account("Asset", "Mono Black", List(uah, usd))
      white  <- account("Asset", "Mono White", List(uah, usd))
      privat <- account("Liability", "Privat")
      groc   <- account("Expense", "Продукти")
      fees   <- account("Expense", "Комісії")
      system <- c.get("/api/accounts")
      sys = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield World(wallet, uah, usd, black, white, privat, groc, fees, sys("Unsorted"))
  }

  def posting(account: String, asset: String, amount: String): String =
    s"""{"account":"$account","asset":"$asset","amount":"$amount","tags":[]}"""

  def entryBody(
      at: String,
      postings: List[(String, String, String)],
      description: Option[String] = None,
      kind: Option[String] = None,
      tags: List[(String, String)] = Nil,
      version: Option[Int] = None
  ): String = {
    val d = description.fold("")(d => s""","description":"$d"""")
    val k = kind.fold("")(k => s""","kind":"$k"""")
    val v = version.fold("")(v => s""","version":$v""")
    val t = tags.map((key, value) => s"""{"key":"$key","value":"$value"}""").mkString("[", ",", "]")
    s"""{"datetime":"$at","tags":$t$d$k$v,"postings":[${postings.map(posting.tupled).mkString(",")}]}"""
  }

  def create(
      c: TestApp.Caller,
      at: String,
      postings: List[(String, String, String)],
      description: Option[String] = None,
      kind: Option[String] = None,
      tags: List[(String, String)] = Nil
  ): Task[TestResponse] = c.post("/api/entries", entryBody(at, postings, description, kind, tags))

  def negate(amount: String): String = plain(-dec(amount))

  /** An entry on `account` (the signed `amount`) against `Unsorted`, as an import writes one. */
  def half(
      c: TestApp.Caller,
      w: World,
      account: String,
      amount: String,
      at: String,
      description: Option[String] = None,
      asset: Option[String] = None,
      tags: List[(String, String)] = Nil
  ): Task[TestResponse] = {
    val a = asset.getOrElse(w.uah)
    create(c, at, List((account, a, amount), (w.unsorted, a, negate(amount))), description, Some("Other"), tags)
  }

  def revision(r: TestResponse): String = s"""{"entry":"${id(r)}","version":${versionOf(r)}}"""

  def mergeBody(outgoing: String, incoming: String): String = s"""{"outgoing":$outgoing,"incoming":$incoming}"""

  def merge(c: TestApp.Caller, outgoing: TestResponse, incoming: TestResponse): Task[TestResponse] =
    c.post("/api/unsorted/merges", mergeBody(revision(outgoing), revision(incoming)))

  def undo(c: TestApp.Caller, transfer: String, version: Int): Task[TestResponse] =
    c.post(s"/api/unsorted/merges/$transfer/undo", s"""{"version":$version}""")

  def dismiss(c: TestApp.Caller, outgoing: String, incoming: String): Task[TestResponse] =
    c.post("/api/unsorted/dismissals", s"""{"outgoing":"$outgoing","incoming":"$incoming"}""")

  def queueIds(c: TestApp.Caller): Task[List[String]] =
    c.get("/api/unsorted?limit=100").map(r => objects(r.at("items")).flatMap(field(_, "id")))

  /** The proposed pairs as (outgoing id, incoming id). */
  def pairIds(c: TestApp.Caller): Task[List[(String, String)]] =
    c.get("/api/unsorted/pairs").map(r =>
      objects(Some(r.json)).flatMap { o =>
        def entry(side: String) = o.get(side).collect { case e: Json.Obj => field(e, "id") }.flatten
        entry("outgoing").zip(entry("incoming"))
      }
    )

  def mergeEntries(c: TestApp.Caller, query: String = ""): Task[List[Json.Obj]] =
    c.get(s"/api/unsorted/merges$query").map(r => objects(r.at("items")))

  def versionsOf(c: TestApp.Caller, entry: String): Task[List[(Int, Boolean)]] =
    c.get(s"/api/entries/$entry/versions").map(r =>
      objects(Some(r.json)).flatMap(o =>
        o.get("version").collect { case Json.Num(n) => n.intValue }.zip(o.get("deleted").collect { case Json.Bool(b) => b })
      )
    )

  /** "account asset amount" of every posting of an entry. */
  def lines(j: Option[Json]): List[String] =
    objects(j.flatMap { case o: Json.Obj => o.get("postings"); case _ => None }).map(p =>
      s"${field(p, "account").get} ${field(p, "asset").get} ${plain(dec(field(p, "amount").get))}"
    )

  def lines(r: TestResponse): List[String] = lines(Some(r.json))

  /** The postings of an entry as (account, asset, amount), to send them back in an update. */
  def postingsOf(r: TestResponse): List[(String, String, String)] =
    objects(r.at("postings")).map(p => (field(p, "account").get, field(p, "asset").get, plain(dec(field(p, "amount").get))))

  /** An update of the entry that keeps everything but the description. */
  def redescribe(c: TestApp.Caller, e: TestResponse, description: String): Task[TestResponse] =
    c.put(
      s"/api/entries/${id(e)}",
      entryBody(e.str("datetime").get, postingsOf(e), Some(description), e.str("kind"), version = Some(versionOf(e)))
    )

  /** The entry as it was at a version, from its history. */
  def atVersion(c: TestApp.Caller, entry: String, version: Int): Task[Option[Json.Obj]] =
    c.get(s"/api/entries/$entry/versions").map(r =>
      objects(Some(r.json)).find(_.get("version").contains(Json.Num(version))).flatMap(_.get("entry")).collect { case o: Json.Obj => o }
    )

  /** The balance of every account and asset as "account asset" -> amount. */
  def balances(c: TestApp.Caller): Task[Map[String, BigDecimal]] =
    c.get("/api/balances?at=2027-01-01T00:00:00Z").map(r =>
      objects(Some(r.json)).map(o => s"${field(o, "account").get} ${field(o, "asset").get}" -> dec(field(o, "amount").get)).toMap
    )

  def entry(c: TestApp.Caller, entry: String): Task[TestResponse] = c.get(s"/api/entries/$entry")
}
