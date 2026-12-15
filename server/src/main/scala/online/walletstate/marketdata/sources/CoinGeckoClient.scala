package online.walletstate.marketdata.sources

import zio.*
import zio.http.Headers
import zio.json.ast.Json

import java.net.URLEncoder
import java.time.Instant

/** Prices of coins in US dollars from the CoinGecko API; the demo key, when there is one, goes in a header. */
final case class CoinGeckoClient(http: SourceHttp, baseUrl: String, demoKey: Option[String]) {
  import SourceHttp.*

  private val headers: Headers = demoKey.fold(Headers.empty)(k => Headers("x-cg-demo-api-key", k))

  /** The current price of each coin that CoinGecko knows, by coin id. */
  def now(ids: List[String]): IO[SourceError, Map[String, BigDecimal]] =
    http.getJson(s"$baseUrl/api/v3/simple/price?ids=${ids.map(encode).mkString(",")}&vs_currencies=usd", headers).flatMap {
      case Json.Obj(fields) =>
        ZIO.succeed(fields.toList.flatMap((id, v) =>
          v.asInstanceOf[Json] match {
            case o: Json.Obj => o.get("usd").flatMap(decimal).map(id -> _)
            case _           => None
          }
        ).toMap)
      case _ => ZIO.fail(SourceError("The CoinGecko answer is not an object"))
    }

  /** The price points of one coin between two instants, oldest first. */
  def range(id: String, from: Instant, to: Instant): IO[SourceError, List[(Instant, BigDecimal)]] =
    http
      .getJson(
        s"$baseUrl/api/v3/coins/${encode(id)}/market_chart/range?vs_currency=usd&from=${from.getEpochSecond}&to=${to.getEpochSecond}",
        headers
      )
      .flatMap {
        case o: Json.Obj =>
          o.get("prices") match {
            case Some(Json.Arr(points)) =>
              ZIO.succeed(points.toList.flatMap {
                case Json.Arr(Chunk(ms, price)) =>
                  for {
                    t <- decimal(ms)
                    p <- decimal(price)
                  } yield Instant.ofEpochMilli(t.toLong) -> p
                case _ => None
              }.sortBy(_._1))
            case _ => ZIO.fail(SourceError("The CoinGecko answer has no prices"))
          }
        case _ => ZIO.fail(SourceError("The CoinGecko answer is not an object"))
      }

  private def encode(s: String): String = URLEncoder.encode(s, "UTF-8")
}
