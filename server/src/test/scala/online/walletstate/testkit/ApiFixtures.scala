package online.walletstate.testkit

import zio.*
import zio.http.*
import zio.json.*
import zio.json.ast.Json

/** The calls and the reading of answers that the API specs share. */
object ApiFixtures {

  def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  def objects(j: Option[Json]): List[Json.Obj] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case o: Json.Obj => o }
    case _                  => Nil
  }

  def objects(r: TestResponse): List[Json.Obj] = objects(Some(r.json))

  def strings(j: Option[Json]): List[String] = j match {
    case Some(Json.Arr(xs)) => xs.toList.collect { case Json.Str(s) => s }
    case _                  => Nil
  }

  def field(o: Json.Obj, name: String): Option[String] = o.get(name).collect { case Json.Str(s) => s }

  /** The fields a validation refused, in the order of the answer. */
  def violated(r: TestResponse): List[String] = objects(r.at("details", "fields")).map(field(_, "field").getOrElse(""))

  def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  /** `key=value` pairs as the tags of a body. */
  def tagJson(pairs: List[String]): String =
    pairs.map(_.split("=", 2)).map(p => s"""{"key":${Json.Str(p(0)).toJson},"value":${Json.Str(p(1)).toJson}}""").mkString("[", ",", "]")

  /** A new user in their own wallet, with the id of the wallet. */
  def member(routes: Routes[Any, Response], username: String): Task[(TestApp.Caller, String)] =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  def memberCaller(routes: Routes[Any, Response], username: String): Task[TestApp.Caller] = member(routes, username).map(_._1)

  /** A new administrator without a wallet. */
  def admin(routes: Routes[Any, Response], username: String): Task[TestApp.Caller] =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")
    } yield c

  /** A global currency written past the API. */
  def globalAsset(n: Long, ticker: String): Task[String] =
    TestSql
      .execute(
        s"INSERT INTO assets (id, scope, wallet_id, type, ticker, name, is_active) VALUES ($n, 'Global', NULL, 'Fiat', '$ticker', '$ticker', true)"
      )
      .as(n.toString)
}
