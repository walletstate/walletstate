package online.walletstate.wallets

import online.walletstate.testkit.ApiFixtures.id
import online.walletstate.testkit.{TestApp, TestResponse}
import zio.*

import java.net.URLEncoder
import java.nio.charset.StandardCharsets

/** The calls the analytics specs share. */
object AnalyticsFixtures {

  def enc(s: String): String = URLEncoder.encode(s, StandardCharsets.UTF_8)

  def post(c: TestApp.Caller, path: String, body: String): Task[String] = c.post(path, body).map(id)

  def account(c: TestApp.Caller, tpe: String, name: String, folder: Option[String] = None): Task[String] =
    post(
      c,
      "/api/accounts",
      s"""{"type":"$tpe","folder":${folder.fold("null")(f => s"\"$f\"")},"name":"$name","supportedAssets":[],"tags":[]}"""
    )

  def totals(c: TestApp.Caller, params: String): Task[TestResponse] = c.get(s"/api/analytics/categories?$params")
}
