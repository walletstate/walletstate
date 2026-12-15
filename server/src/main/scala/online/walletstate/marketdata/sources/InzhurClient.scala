package online.walletstate.marketdata.sources

import zio.*
import zio.json.ast.Json

/** The net asset value in hryvnias of the Inzhur funds, from the list of assets of its dashboard API (undocumented, so read leniently). */
final case class InzhurClient(http: SourceHttp, baseUrl: String) {

  /** The `navUAH` of every asset that has one, by slug. */
  def navs: IO[SourceError, Map[String, BigDecimal]] =
    http.getJson(s"$baseUrl/dashboard/_api/assets").flatMap {
      case Json.Arr(items) =>
        ZIO.succeed(items.toList.flatMap {
          case o: Json.Obj =>
            for {
              slug <- SourceHttp.text(o.get("slug"))
              nav  <- o.get("assetDetails").flatMap(field("prices")).flatMap(field("navUAH")).flatMap(SourceHttp.decimal)
            } yield slug -> nav
          case _ => None
        }.toMap)
      case _ => ZIO.fail(SourceError("The Inzhur answer is not a list"))
    }

  private def field(name: String)(json: Json): Option[Json] = json match {
    case o: Json.Obj => o.get(name)
    case _           => None
  }
}
