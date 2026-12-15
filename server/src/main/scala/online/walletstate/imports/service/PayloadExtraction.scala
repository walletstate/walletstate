package online.walletstate.imports.service

import online.walletstate.imports.domain.*
import zio.json.*
import zio.json.ast.Json

import java.time.ZoneId

/** Reads a payload text into rows: JSON through the zio-json AST, CSV through the domain's reader; the extraction itself is the domain's. */
object PayloadExtraction {

  def rows(format: MapperFormat, extract: ExtractConfig, payload: String, zone: ZoneId): Either[MapperSampleUnreadable, List[Row]] =
    format match {
      case MapperFormat.Json =>
        payload.fromJson[Json].left.map(e => MapperSampleUnreadable(s"Not valid JSON: ${e.take(200)}")).flatMap { json =>
          Extraction.fromJson(extract, node(json), zone)
        }
      case MapperFormat.Csv =>
        Csv
          .read(payload, extract.delimiter.getOrElse(Delimiter.Comma).char, extract.skipRows.getOrElse(0))
          .left
          .map(MapperSampleUnreadable(_))
          .flatMap(Extraction.fromCsv(extract, _, zone))
    }

  private def node(json: Json): Node = json match {
    case Json.Obj(fields)   => Node.Obj(fields.map((k, v) => k -> node(v)).toMap)
    case Json.Arr(elements) => Node.Arr(elements.map(node).toList)
    case Json.Str(value)    => Node.Str(value)
    case Json.Num(value)    => Node.Num(BigDecimal(value))
    case Json.Bool(value)   => Node.Bool(value)
    case Json.Null          => Node.Null
  }
}
