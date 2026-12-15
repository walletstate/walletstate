package online.walletstate.imports.domain

import zio.schema.{DeriveSchema, Schema}

import java.math.RoundingMode
import java.time.format.DateTimeFormatter
import java.time.{Instant, LocalDate, LocalDateTime, OffsetDateTime, ZoneId, ZonedDateTime}
import scala.util.Try

/** A typed value of a field of a row. */
enum FieldValue {
  case Text(value: String)
  case Number(value: BigDecimal)
  case Moment(value: Instant)

  def show: String = this match {
    case Text(v)   => v
    case Number(v) => v.bigDecimal.toPlainString
    case Moment(v) => v.toString
  }
}

/** Why a value could not be read as the type of its field. */
enum ProblemReason {
  case NotText, NotNumber, NotDateTime, TooPrecise
}

object ProblemReason extends online.walletstate.common.values.EnumCompanion[ProblemReason] {
  given Schema[ProblemReason] = DeriveSchema.gen[ProblemReason]
}

/** A value of a row that cannot be read as its field's type. */
final case class ExtractProblem(field: FieldName, reason: ProblemReason)

object ExtractProblem {
  given Schema[ExtractProblem] = DeriveSchema.gen[ExtractProblem]
}

/** One item of the payload: the fields that are present and the problems of those that could not be read. */
final case class Row(index: Int, values: Map[FieldName, FieldValue], problems: List[ExtractProblem])

/** Turns a parsed payload into rows of typed values. */
object Extraction {

  private val Plain = "^[+-]?[0-9]+(\\.[0-9]+)?$".r

  def fromJson(extract: ExtractConfig, root: Node, zone: ZoneId): Either[MapperSampleUnreadable, List[Row]] = {
    val path    = extract.itemsPath.flatMap(p => JsonPath.parse(ItemsPath.value(p))).getOrElse(JsonPath.Root)
    val readers = extract.fields.map(Reader(_, zone))
    path.get(root, root) match {
      case Some(Node.Arr(items)) => Right(items.zipWithIndex.map((item, i) => jsonRow(readers, root, item, i)))
      case Some(item: Node.Obj)  => Right(List(jsonRow(readers, root, item, 0)))
      case Some(_)               => Left(MapperSampleUnreadable("The items path leads to neither an array nor an object"))
      case None                  => Left(MapperSampleUnreadable("The items path does not exist in the payload"))
    }
  }

  /** A field with the reader of its date-time values, built once: the pattern's formatter is not rebuilt per cell. */
  private final class Reader(val field: Field, zone: ZoneId) {
    private val kind: String = field.transform.format.map(DateFormat.value).getOrElse(DateFormat.Iso)

    private val formatter: Option[DateTimeFormatter] =
      if (kind == DateFormat.EpochSeconds || kind == DateFormat.EpochMillis || kind == DateFormat.Iso) None
      else Try(DateTimeFormatter.ofPattern(kind)).toOption

    def moment(raw: String, numeric: Option[BigDecimal]): Either[ProblemReason, Option[FieldValue]] = {
      val parsed = kind match {
        case DateFormat.EpochSeconds => epoch(numeric.orElse(Try(BigDecimal(raw.trim)).toOption), 1)
        case DateFormat.EpochMillis  => epoch(numeric.orElse(Try(BigDecimal(raw.trim)).toOption), 1000)
        case DateFormat.Iso          => iso(raw.trim, zone)
        case _                       => formatter.flatMap(patterned(raw.trim, _, zone))
      }
      parsed.map(i => Right(Some(FieldValue.Moment(i)))).getOrElse(Left(ProblemReason.NotDateTime))
    }
  }

  private def jsonRow(readers: List[Reader], root: Node, item: Node, index: Int): Row = {
    val read = readers.map { r =>
      val node = JsonPath.parse(FieldSource.value(r.field.source)).flatMap(_.get(root, item))
      r.field.name -> node.fold[Either[ProblemReason, Option[FieldValue]]](Right(None))(jsonValue(r, _))
    }
    assemble(index, read)
  }

  private def jsonValue(reader: Reader, node: Node): Either[ProblemReason, Option[FieldValue]] = {
    val field = reader.field
    (field.`type`, node) match {
      case (_, Node.Null)                    => Right(None)
      case (FieldType.Text, Node.Str(s))     => Right(text(s))
      case (FieldType.Text, Node.Num(n))     => Right(Some(FieldValue.Text(n.bigDecimal.toPlainString)))
      case (FieldType.Text, Node.Bool(b))    => Right(Some(FieldValue.Text(b.toString)))
      case (FieldType.Text, _)               => Left(ProblemReason.NotText)
      case (FieldType.Number, Node.Num(n))   => finish(n, field.transform).map(v => Some(FieldValue.Number(v)))
      case (FieldType.Number, Node.Str(s))   => if (s.trim.isEmpty) Right(None) else number(s, field.transform).map(v => Some(FieldValue.Number(v)))
      case (FieldType.Number, _)             => Left(ProblemReason.NotNumber)
      case (FieldType.DateTime, Node.Num(n)) => reader.moment(n.bigDecimal.toPlainString, Some(n))
      case (FieldType.DateTime, Node.Str(s)) => if (s.trim.isEmpty) Right(None) else reader.moment(s, None)
      case (FieldType.DateTime, _)           => Left(ProblemReason.NotDateTime)
    }
  }

  /** CSV: `records` as `Csv.read` returns them (the skipped lines already dropped), the header still in. */
  def fromCsv(extract: ExtractConfig, records: List[List[String]], zone: ZoneId): Either[MapperSampleUnreadable, List[Row]] = {
    val header   = extract.header.getOrElse(true)
    val names    = if (header) records.headOption.map(_.map(_.trim)) else None
    val rows     = if (header) records.drop(1) else records
    val resolved = extract.fields.map(f => Reader(f, zone) -> column(FieldSource.value(f.source), names, header))
    resolved.collectFirst { case (r, None) => r.field } match {
      case Some(_) if header && names.isEmpty => Left(MapperSampleUnreadable("The CSV has no header row"))
      case Some(f)                            => Left(MapperSampleUnreadable(s"The column «${FieldSource.value(f.source)}» is not in the CSV"))
      case None                               =>
        Right(rows.zipWithIndex.map { (cells, index) =>
          val read = resolved.collect { case (r, Some(i)) =>
            val raw = cells.lift(i).map(_.trim).filter(_.nonEmpty)
            r.field.name -> raw.fold[Either[ProblemReason, Option[FieldValue]]](Right(None))(csvValue(r, _))
          }
          assemble(index, read)
        })
    }
  }

  // The 0-based column of a source: a header name (exact, then ignoring case), else a 1-based number.
  private def column(source: String, names: Option[List[String]], header: Boolean): Option[Int] = {
    val byName = names.flatMap { ns =>
      val exact = ns.indexOf(source)
      if (exact >= 0) Some(exact) else Some(ns.indexWhere(_.equalsIgnoreCase(source))).filter(_ >= 0)
    }
    val byNumber = source.toIntOption.filter(_ >= 1).map(_ - 1)
    if (header) byName.orElse(byNumber.filter(_ => names.isDefined)) else byNumber
  }

  private def csvValue(reader: Reader, raw: String): Either[ProblemReason, Option[FieldValue]] =
    reader.field.`type` match {
      case FieldType.Text     => Right(Some(FieldValue.Text(raw)))
      case FieldType.Number   => number(raw, reader.field.transform).map(v => Some(FieldValue.Number(v)))
      case FieldType.DateTime => reader.moment(raw, None)
    }

  private def assemble(index: Int, read: List[(FieldName, Either[ProblemReason, Option[FieldValue]])]): Row =
    Row(
      index,
      read.collect { case (name, Right(Some(value))) => name -> value }.toMap,
      read.collect { case (name, Left(reason)) => ExtractProblem(name, reason) }
    )

  private def text(raw: String): Option[FieldValue] = Some(raw.trim).filter(_.nonEmpty).map(FieldValue.Text(_))

  /**
   * The decimal of a text: digits with an optional sign and fraction, the separator per `decimalComma`, spaces ignored; then `scale` and `negate`.
   */
  def number(raw: String, transform: Transform): Either[ProblemReason, BigDecimal] = {
    val spaced = raw.filterNot(c => Character.isWhitespace(c) || Character.isSpaceChar(c))
    val plain  = if (transform.decimalComma) spaced.replace(',', '.') else spaced
    if (!Plain.matches(plain)) Left(ProblemReason.NotNumber)
    else finish(BigDecimal(plain), transform)
  }

  // Scaled, negated and checked against the ledger's limits: at most 38 digits and 18 decimal places.
  private def finish(value: BigDecimal, transform: Transform): Either[ProblemReason, BigDecimal] = {
    val scaled  = BigDecimal(value.bigDecimal.movePointLeft(transform.scale))
    val signed  = if (transform.negate) BigDecimal(scaled.bigDecimal.negate()) else scaled
    val trimmed = if (signed.scale > 18) BigDecimal(signed.bigDecimal.stripTrailingZeros) else signed
    if (trimmed.precision > 38 || trimmed.scale > 18) Left(ProblemReason.TooPrecise) else Right(trimmed)
  }

  private def epoch(value: Option[BigDecimal], perSecond: Int): Option[Instant] =
    value.flatMap { v =>
      Try {
        val seconds = v.bigDecimal.divide(java.math.BigDecimal.valueOf(perSecond.toLong))
        val whole   = seconds.setScale(0, RoundingMode.FLOOR)
        val nanos   = seconds.subtract(whole).movePointRight(9).setScale(0, RoundingMode.FLOOR)
        Instant.ofEpochSecond(whole.longValueExact, nanos.longValueExact)
      }.toOption
    }

  private def iso(raw: String, zone: ZoneId): Option[Instant] =
    Try(OffsetDateTime.parse(raw).toInstant)
      .orElse(Try(ZonedDateTime.parse(raw).toInstant))
      .orElse(Try(Instant.parse(raw))).orElse(Try(LocalDateTime.parse(raw).atZone(zone).toInstant)).toOption

  private def patterned(raw: String, formatter: DateTimeFormatter, zone: ZoneId): Option[Instant] =
    Try {
      formatter.parseBest(raw, ZonedDateTime.from(_), LocalDateTime.from(_), LocalDate.from(_)) match {
        case z: ZonedDateTime => z.toInstant
        case l: LocalDateTime => l.atZone(zone).toInstant
        case d: LocalDate     => d.atStartOfDay(zone).toInstant
        case other            => throw new IllegalStateException(s"Unexpected $other")
      }
    }.toOption
}
