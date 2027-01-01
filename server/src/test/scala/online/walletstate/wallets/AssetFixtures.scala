package online.walletstate.wallets

import online.walletstate.testkit.ApiFixtures.id
import online.walletstate.testkit.TestApp
import zio.*

/** The assets the bond terms and distributions specs share. */
object AssetFixtures {

  def assetBody(tpe: String, ticker: String, scale: Option[Int] = None, isActive: Option[Boolean] = None): String =
    s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]${scale.fold("")(s => s""","scale":$s""")}${isActive.fold("")(a =>
        s""","isActive":$a"""
      )}}"""

  def custom(c: TestApp.Caller, tpe: String, ticker: String, scale: Option[Int] = None): Task[String] =
    c.post("/api/assets", assetBody(tpe, ticker, scale)).map(id)

  def global(a: TestApp.Caller, tpe: String, ticker: String, scale: Option[Int] = None): Task[String] =
    a.post("/api/admin/assets", assetBody(tpe, ticker, scale)).map(id)
}
