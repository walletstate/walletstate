package online.walletstate.wallets

import online.walletstate.common.ids.WalletId
import online.walletstate.testkit.{TestApp, TestResponse, TestSql}
import online.walletstate.WalletStateServer
import zio.*

/** A server with a signed-in member in a wallet of their own, and the calls the access token specs share. */
object AccessFixtures {

  final case class Member(c: TestApp.Caller, wallet: String)

  def member(server: WalletStateServer, username: String): Task[Member] =
    for {
      c      <- TestApp.caller(server.app)
      _      <- c.register(username)
      wallet <- c.createWallet(s"Гаманець $username")
    } yield Member(c, wallet.str("id").getOrElse(throw new IllegalStateException(wallet.body)))

  def body(name: String, wallet: String, scope: String, days: Option[Int]): String =
    targetBody(name, s"""{"kind":"Wallet","walletId":"$wallet"}""", scope, days)

  def targetBody(name: String, target: String, scope: String, days: Option[Int]): String =
    s"""{"name":"$name","target":$target,"scope":"$scope","expiresInDays":${days.fold("null")(_.toString)}}"""

  def create(
      c: TestApp.Caller,
      wallet: String,
      scope: String = "Read",
      name: String = "Claude Code",
      days: Option[Int] = Some(90)
  ): Task[TestResponse] =
    c.post("/api/access-tokens", body(name, wallet, scope, days))

  def createAdmin(c: TestApp.Caller, scope: String = "Read", name: String = "Admin", days: Option[Int] = Some(90)): Task[TestResponse] =
    c.post("/api/access-tokens", targetBody(name, """{"kind":"Admin"}""", scope, days))

  def promote(username: String): Task[Unit] = TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")

  def demote(username: String): Task[Unit] = TestSql.execute(s"UPDATE users SET role = 'User' WHERE username = '$username'")

  /** A signed-in administrator with no wallet. */
  def administrator(server: WalletStateServer, username: String = "root"): Task[TestApp.Caller] =
    for {
      c <- TestApp.caller(server.app)
      _ <- c.register(username)
      _ <- promote(username)
    } yield c

  def secretOf(r: TestResponse): String = r.str("secret").getOrElse(throw new IllegalStateException(r.body))

  def walletId(s: String): WalletId = WalletId.parse(s).toOption.get

  def sha256Hex(s: String): String =
    java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes("UTF-8")).map(b => f"${b & 0xff}%02x").mkString
}
