package online.walletstate.wallets

import online.walletstate.testkit.ApiFixtures.{field, objects, quoted}
import online.walletstate.testkit.{TestApp, TestResponse}
import zio.*
import zio.json.ast.Json
import zio.test.TestClock

import java.time.Instant

/** The calls the deposit and holding specs share. */
object InstrumentFixtures {

  def on(date: String): UIO[Unit] = TestClock.setTime(Instant.parse(s"${date}T10:00:00Z"))

  def account(c: TestApp.Caller, tpe: String, name: String, assets: List[String] = Nil): Task[TestResponse] =
    c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""")

  def entry(
      c: TestApp.Caller,
      at: String,
      postings: List[(String, String, String)],
      description: Option[String] = None
  ): Task[TestResponse] = {
    val ps = postings.map((a, s, amount) => s"""{"account":"$a","asset":"$s","amount":"$amount","tags":[]}""").mkString(",")
    c.post("/api/entries", s"""{"datetime":"$at","tags":[]${description.fold("")(d => s""","description":"$d"""")},"postings":[$ps]}""")
  }

  def payments(r: TestResponse): List[Json.Obj] = objects(r.at("payments"))

  def parts(p: Json.Obj): List[Json.Obj] = objects(p.get("parts"))

  def amountsOf(p: Json.Obj): List[String] =
    (p.get("gross").toList ++ p.get("taxes").toList.flatMap { case Json.Arr(xs) => xs.toList; case _ => Nil } ++ p.get("net").toList).collect {
      case Json.Str(s) => s
    }

  def postingsOf(r: TestResponse): List[(String, String, String, Option[String])] =
    objects(r.at("postings")).map(p => (field(p, "account").get, field(p, "asset").get, field(p, "amount").get, field(p, "subject")))

  def balanceOf(c: TestApp.Caller, account: String, asset: String): Task[String] =
    c.get(s"/api/balances?account=$account").map(r =>
      objects(Some(r.json)).find(field(_, "asset").contains(asset)).flatMap(field(_, "amount")).getOrElse("0")
    )
}
