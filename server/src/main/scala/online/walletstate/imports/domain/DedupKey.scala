package online.walletstate.imports.domain

import zio.schema.annotation.{caseName, discriminatorName}
import zio.schema.{DeriveSchema, Schema}

import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/** How a source builds the dedup key of each row, discriminated by `kind`. */
@discriminatorName("kind")
sealed trait DedupKey {

  /** The fields the key reads. */
  def fieldNames: List[FieldName] = this match {
    case DedupKey.FieldKey(f)   => List(f)
    case DedupKey.FieldsKey(fs) => fs
    case _                      => Nil
  }
}

object DedupKey {
  val MinFields: Int = 2
  val MaxFields: Int = 5

  /** The value of one `Text` or `Number` field. */
  @caseName("Field") final case class FieldKey(field: FieldName) extends DedupKey

  /** The values of 2 to 5 fields, in order. */
  @caseName("Fields") final case class FieldsKey(fields: List[FieldName]) extends DedupKey

  /** A hash of all the row's field values. */
  @caseName("RowHash") case object RowHash extends DedupKey

  /** A hash of the delivery's payload with the row's index. */
  @caseName("PayloadHash") case object PayloadHash extends DedupKey

  given Schema[DedupKey] = DeriveSchema.gen[DedupKey]

  /** The key of a row, or none when every field the key reads is absent. */
  def of(key: DedupKey, row: Row, payload: String): Option[String] = key match {
    case FieldKey(f)   => row.values.get(f).map(_.show)
    case FieldsKey(fs) =>
      val values = fs.map(row.values.get)
      Option.when(values.exists(_.nonEmpty))(values.map(_.fold("null")(v => string(v.show))).mkString("[", ",", "]"))
    case RowHash =>
      val entries = row.values.toList.map((name, value) => FieldName.value(name) -> string(value.show)).sortBy(_._1)
      Some(s"sha256:${hex(entries.map((n, v) => s"${string(n)}:$v").mkString("{", ",", "}"))}")
    case PayloadHash => Some(s"sha256:${hex(payload)}#${row.index}")
  }

  private def hex(text: String): String =
    MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)).map(b => f"${b & 0xff}%02x").mkString

  private def string(s: String): String = {
    val out = new StringBuilder("\"")
    s.foreach {
      case '"'          => out.append("\\\"")
      case '\\'         => out.append("\\\\")
      case '\n'         => out.append("\\n")
      case '\r'         => out.append("\\r")
      case '\t'         => out.append("\\t")
      case c if c < ' ' => out.append(f"\\u${c.toInt}%04x")
      case c            => out.append(c)
    }
    out.append('"').toString
  }
}
