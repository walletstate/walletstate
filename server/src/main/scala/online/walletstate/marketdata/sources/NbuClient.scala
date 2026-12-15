package online.walletstate.marketdata.sources

import zio.*
import zio.json.ast.Json

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import scala.util.Try

/** The official exchange rates of the National Bank of Ukraine, per one unit of a currency, in hryvnias. */
final case class NbuClient(http: SourceHttp, baseUrl: String) {
  import SourceHttp.*

  /** The rates of every currency the NBU published for a date, by upper-case ISO code; empty when it published none. */
  def day(date: LocalDate): IO[SourceError, Map[String, BigDecimal]] =
    rows(s"$baseUrl/NBUStatService/v1/statdirectory/exchange?date=${basic(date)}&json").map { objects =>
      (for {
        o    <- objects
        code <- SourceHttp.text(o.get("cc"))
        rate <- o.get("rate").flatMap(decimal)
      } yield code.toUpperCase -> rate).toMap
    }

  /** The rates of one currency over a range of dates, by date; a date the NBU did not publish is missing. */
  def range(code: String, from: LocalDate, to: LocalDate): IO[SourceError, Map[LocalDate, BigDecimal]] =
    rows(
      s"$baseUrl/NBU_Exchange/exchange_site?start=${basic(from)}&end=${basic(to)}&valcode=${code.toLowerCase}&sort=exchangedate&order=asc&json"
    ).map { objects =>
      (for {
        o    <- objects
        date <- SourceHttp.text(o.get("exchangedate")).flatMap(d => Try(LocalDate.parse(d.trim, NbuClient.Date)).toOption)
        rate <- o.get("rate_per_unit").flatMap(decimal)
      } yield date -> rate).toMap
    }

  private def rows(url: String): IO[SourceError, List[Json.Obj]] =
    http.getJson(url).flatMap {
      case Json.Arr(items) => ZIO.succeed(items.toList.collect { case o: Json.Obj => o })
      case _               => ZIO.fail(SourceError("The NBU answer is not a list"))
    }
}

object NbuClient {
  val Date: DateTimeFormatter = DateTimeFormatter.ofPattern("dd.MM.yyyy")
}
