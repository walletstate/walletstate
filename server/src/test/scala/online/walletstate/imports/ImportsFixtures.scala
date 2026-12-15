package online.walletstate.imports

import online.walletstate.testkit.{TestApp, TestHttp, TestResponse}
import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json

/** The wallet, lookups and Monobank mapper that the imports specs build through the API. */
object ImportsFixtures {

  def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).flatMap(field(_, "field"))

  def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  final case class World(
      uah: String,
      usd: String,
      mono: String,
      groceries: String,
      restaurants: String,
      salary: String,
      bankFees: String,
      unsorted: String
  )

  def world(c: TestApp.Caller): Task[World] = {
    def asset(t: String) = c.post("/api/assets", s"""{"type":"Fiat","ticker":"$t","name":"$t","identifiers":[]}""").map(id)
    def account(tpe: String, name: String, assets: List[String] = Nil) =
      c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""").map(id)
    for {
      uah    <- asset("UAH")
      usd    <- asset("USD")
      mono   <- account("Asset", "Mono Black", List(uah))
      groc   <- account("Expense", "Продукти")
      rest   <- account("Expense", "Ресторани")
      sal    <- account("Income", "Зарплата")
      fees   <- account("Expense", "Комісії банку")
      system <- c.get("/api/accounts")
      sys = objects(Some(system.json)).flatMap(o => field(o, "role").zip(field(o, "id"))).toMap
    } yield World(uah, usd, mono, groc, rest, sal, fees, sys("Unsorted"))
  }

  def exact(text: String, to: String)            = s"""{"match":{"kind":"Exact","text":"$text"},"target":"$to"}"""
  def keyword(text: String, to: String)          = s"""{"match":{"kind":"Keyword","text":"$text"},"target":"$to"}"""
  def range(from: String, to: String, t: String) = s"""{"match":{"kind":"Range","from":"$from","to":"$to"},"target":"$t"}"""

  def lookupBody(name: String, target: String, entries: List[String], default: Option[String]): String =
    s"""{"name":"$name","target":"$target","entries":${entries.mkString("[", ",", "]")},"default":${default.fold("null")(d => s"\"$d\"")}}"""

  def updateBody(name: String, entries: List[String], default: Option[String] = None): String =
    s"""{"name":"$name","entries":${entries.mkString("[", ",", "]")},"default":${default.fold("null")(d => s"\"$d\"")}}"""

  def createLookup(c: TestApp.Caller, name: String, target: String, entries: List[String], default: Option[String] = None) =
    c.post("/api/imports/lookups", lookupBody(name, target, entries, default))

  final case class Lookups(cards: String, currencies: String, mcc: String)

  def lookups(c: TestApp.Caller, w: World): Task[Lookups] =
    for {
      cards <- createLookup(c, "Mono cards", "Account", List(exact("abc", w.mono))).map(id)
      cur   <- createLookup(c, "Currencies", "Asset", List(exact("980", w.uah), exact("840", w.usd))).map(id)
      mcc   <- createLookup(c, "MCC", "Account", List(range("5411", "5411", w.groceries), range("5811", "5814", w.restaurants))).map(id)
    } yield Lookups(cards, cur, mcc)

  def fieldJson(name: String, source: String, tpe: String, scale: Int = 0, comma: Boolean = false, format: Option[String] = None): String = {
    val f = format.fold("")(f => s""","format":"$f"""")
    s"""{"name":"$name","source":"$source","type":"$tpe","transform":{"decimalComma":$comma,"scale":$scale,"negate":false$f}}"""
  }

  val monoFields = List(
    fieldJson("card", "$.data.account", "Text"),
    fieldJson("id", "id", "Text"),
    fieldJson("time", "time", "DateTime", format = Some("EpochSeconds")),
    fieldJson("amount", "amount", "Number", scale = 2),
    fieldJson("currency", "currencyCode", "Text"),
    fieldJson("mcc", "mcc", "Number"),
    fieldJson("description", "description", "Text"),
    fieldJson("fee", "commissionRate", "Number", scale = 2)
  )

  def monoBindings(l: Lookups, w: World, amount: String = "amount", account: Option[String] = None, fee: Option[String] = None): String = {
    val acc = account.getOrElse(s"""{"lookup":"${l.cards}","field":"card"}""")
    s"""{"account":$acc,"amount":"$amount","asset":{"lookup":"${l.currencies}","field":"currency"},"datetime":"time","description":"description","counterpart":{"lookup":"${l.mcc}","fields":["mcc","description"]},"fees":[{"field":"fee","category":"${fee
        .getOrElse(w.bankFees)}"}],"tags":[]}"""
  }

  def monoMapper(l: Lookups, w: World, name: String = "Monobank", bindings: Option[String] = None, fields: List[String] = monoFields): String =
    s"""{"name":"$name","format":"Json","extract":{"itemsPath":"data.statementItem","fields":${fields.mkString(
        "[",
        ",",
        "]"
      )}},"bindings":${bindings
        .getOrElse(monoBindings(l, w))}}"""

  def item(n: Int, amount: Long = -81074, mcc: Long = 5411, description: String = "Сільпо", fee: Long = 0, currency: Long = 980) =
    s"""{"id":"Zx$n","time":1733822400,"amount":$amount,"currencyCode":$currency,"mcc":$mcc,"description":"$description","commissionRate":$fee}"""

  def webhook(items: String*): String =
    s"""{"type":"StatementItem","data":{"account":"abc","statementItem":${if (items.size == 1) items.head else items.mkString("[", ",", "]")}}}"""

  def previewBody(mapper: String, sample: String): String = s"""{"mapper":$mapper,"sample":${Json.Str(sample).toJson}}"""

  def rowsOf(r: TestResponse): List[Json.Obj] = objects(r.at("rows"))

  def outcomeOf(row: Json.Obj): Json.Obj = row.get("outcome").collect { case o: Json.Obj => o }.get

  def draftLines(row: Json.Obj): List[String] =
    outcomeOf(row).get("draft").collect { case d: Json.Obj => objects(d.get("postings")) }.getOrElse(Nil).map { p =>
      s"${field(p, "account").get} ${field(p, "asset").get} ${BigDecimal(field(p, "amount").get).bigDecimal.stripTrailingZeros.toPlainString}"
    }
}

object IngestFixtures {
  import ImportsFixtures.*

  def dedupField(name: String = "id"): String = s"""{"kind":"Field","field":"$name"}"""

  def sourceBody(
      name: String,
      mapper: String,
      dedup: String = dedupField(),
      mode: String = "Review",
      active: Boolean = true
  ): String = s"""{"name":"$name","mapper":"$mapper","dedup":$dedup,"commitMode":"$mode","isActive":$active}"""

  def newSourceBody(name: String, mapper: String, dedup: String = dedupField(), mode: String = "Review", active: Boolean = true): String =
    s"""{"kind":"Webhook",${sourceBody(name, mapper, dedup, mode, active).drop(1)}"""

  /** A wallet with the world, lookups and the Monobank mapper; the caller and the mapper id. */
  def withMapper(routes: Routes[Any, Response], username: String): Task[(TestApp.Caller, World, Lookups, String)] =
    for {
      (c, _) <- member(routes, username)
      w      <- world(c)
      l      <- lookups(c, w)
      m      <- c.post("/api/imports/mappers", monoMapper(l, w)).map(id)
    } yield (c, w, l, m)

  def createSource(
      c: TestApp.Caller,
      mapper: String,
      name: String = "Mono Black",
      dedup: String = dedupField(),
      mode: String = "Review",
      active: Boolean = true
  ): Task[TestResponse] = c.post("/api/imports/sources", newSourceBody(name, mapper, dedup, mode, active))

  def secretOf(r: TestResponse): String = r.str("webhook", "secret").getOrElse(throw new IllegalStateException(r.body))

  /** A request to the public hook, without any session. */
  def hook(
      routes: Routes[Any, Response],
      secret: String,
      body: String,
      contentType: Option[String] = Some("application/json")
  ): Task[TestResponse] = {
    val base = Request.post(TestHttp.url(s"/api/imports/hooks/$secret"), Body.fromString(body))
    TestHttp.run(routes, contentType.fold(base)(t => base.addHeader(Header.ContentType(MediaType.parseCustomMediaType(t).get))))
  }
}

object IngestSteps {
  import ImportsFixtures.*

  def itemsOf(c: TestApp.Caller, source: String, query: String = ""): Task[List[Json.Obj]] =
    c.get(s"/api/imports/sources/$source/items$query").map(r => objects(r.at("items")))

  /** The statuses of the source's items, oldest first. */
  def statuses(c: TestApp.Caller, source: String): Task[List[String]] = itemsOf(c, source).map(_.reverse.flatMap(field(_, "status")))

  def itemIds(c: TestApp.Caller, source: String, status: String): Task[List[String]] =
    itemsOf(c, source, s"?status=$status").map(_.reverse.flatMap(field(_, "id")))

  def deliveriesOf(c: TestApp.Caller, source: String): Task[List[Json.Obj]] =
    c.get(s"/api/imports/sources/$source/deliveries").map(r => objects(r.at("items")))

  def idsOf(r: TestResponse): List[String] = objects(Some(r.json)).flatMap(field(_, "id"))
}
