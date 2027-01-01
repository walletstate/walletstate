package online.walletstate.wallets

import online.walletstate.testkit.ApiFixtures.id
import online.walletstate.testkit.{TestApp, TestResponse}
import zio.*

/** The calls the price specs share. */
object PriceFixtures {

  def customAsset(c: TestApp.Caller, ticker: String): Task[String] =
    c.post("/api/assets", s"""{"type":"RealEstate","ticker":"$ticker","name":"$ticker","identifiers":[]}""").map(id)

  def enable(c: TestApp.Caller, asset: String): Task[TestResponse] = c.post("/api/wallet-assets", s"""{"asset":"$asset"}""")

  def priceBody(base: String, quote: String, at: String, value: String): String =
    s"""{"base":"$base","quote":"$quote","at":"$at","value":"$value"}"""

  def manual(c: TestApp.Caller, base: String, quote: String, at: String, value: String): Task[TestResponse] =
    c.post("/api/prices", priceBody(base, quote, at, value))

  def market(a: TestApp.Caller, base: String, quote: String, at: String, value: String): Task[TestResponse] =
    a.post("/api/admin/prices", priceBody(base, quote, at, value))
}
