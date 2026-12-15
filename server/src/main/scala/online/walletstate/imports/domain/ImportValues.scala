package online.walletstate.imports.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.IdCompanion
import online.walletstate.common.validation.{Constraint, Rule}
import online.walletstate.common.values.{DecimalCompanion, EnumCompanion, ValueCompanion}
import zio.prelude.Validation
import zio.schema.{DeriveSchema, Schema}

import java.time.format.DateTimeFormatter
import scala.util.Try

opaque type LookupId = Long
object LookupId extends IdCompanion[LookupId]

opaque type MapperId = Long
object MapperId extends IdCompanion[MapperId]

/** The id of what a lookup resolves to: an account id in an `Account` lookup, an asset id in an `Asset` lookup. */
opaque type TargetId = Long
object TargetId extends IdCompanion[TargetId]

opaque type LookupName = String

object LookupName extends ValueCompanion[String, LookupName](Constraint.text(maxLength = 64)) {
  given Example[LookupName] = Example.of("MCC")
}

opaque type MapperName = String

object MapperName extends ValueCompanion[String, MapperName](Constraint.text(maxLength = 64)) {
  given Example[MapperName] = Example.of("Monobank")
}

opaque type FieldName = String

object FieldName
    extends ValueCompanion[String, FieldName](
      Constraint.text(maxLength = 32, pattern = Some("fieldName" -> "^[a-z][a-zA-Z0-9_]{0,31}$".r))
    ) {
  given Example[FieldName] = Example.of("amount")
}

/** The text of an `Exact` or a `Keyword` matcher. */
opaque type MatchText = String

object MatchText extends ValueCompanion[String, MatchText](Constraint.text(maxLength = 128)) {
  given Example[MatchText] = Example.of("Сільпо")
}

/** An end of a `Range` matcher: a decimal of any sign; JSON string. */
opaque type RangeBound = BigDecimal

object RangeBound extends DecimalCompanion[RangeBound](None, _ => true) {
  given Example[RangeBound] = Example.of(BigDecimal("5411"))
}

/** Where a field is read from: a path in a JSON item, a CSV column name or a 1-based column number. */
opaque type FieldSource = String

object FieldSource extends ValueCompanion[String, FieldSource](Constraint.text(maxLength = 200)) {
  given Example[FieldSource] = Example.of("$.data.account")
}

/** The path to the rows of a JSON payload; empty is the root. */
opaque type ItemsPath = String

object ItemsPath
    extends ValueCompanion[String, ItemsPath](new Constraint[String, String] {
      private val Format = Rule.Pattern("jsonPath")

      val rules: List[Rule] = List(Rule.MaxLength(200), Format)

      def validate(raw: String): Validation[Rule, String] = {
        val text = raw.trim
        if (text.length > 200) Validation.fail(Rule.MaxLength(200))
        else if (text.nonEmpty && JsonPath.parse(text).isEmpty) Validation.fail(Format)
        else Validation.succeed(text)
      }
    }) {
  given Example[ItemsPath] = Example.of("data.statementItem")
}

/** How a date-time field is read: `EpochSeconds`, `EpochMillis`, `Iso` or a `DateTimeFormatter` pattern. */
opaque type DateFormat = String

object DateFormat
    extends ValueCompanion[String, DateFormat](new Constraint[String, String] {
      private val Format = Rule.Pattern("datePattern")

      val rules: List[Rule] = List(Rule.Required, Rule.MaxLength(64), Format)

      def validate(raw: String): Validation[Rule, String] = {
        val text = raw.trim
        if (text.isEmpty) Validation.fail(Rule.Required)
        else if (text.length > 64) Validation.fail(Rule.MaxLength(64))
        else if (DateFormat.Keywords.contains(text) || Try(DateTimeFormatter.ofPattern(text)).isSuccess) Validation.succeed(text)
        else Validation.fail(Format)
      }
    }) {
  val EpochSeconds = "EpochSeconds"
  val EpochMillis  = "EpochMillis"
  val Iso          = "Iso"

  val Keywords: Set[String] = Set(EpochSeconds, EpochMillis, Iso)

  given Example[DateFormat] = Example.of(Iso)
}

enum LookupTarget {
  case Account, Asset
}

object LookupTarget extends EnumCompanion[LookupTarget] {
  given Schema[LookupTarget]  = DeriveSchema.gen[LookupTarget]
  given Example[LookupTarget] = Example.of(LookupTarget.Account)
}

enum MapperFormat {
  case Json, Csv
}

object MapperFormat extends EnumCompanion[MapperFormat] {
  given Schema[MapperFormat] = DeriveSchema.gen[MapperFormat]
}

enum FieldType {
  case Text, Number, DateTime
}

object FieldType extends EnumCompanion[FieldType] {
  given Schema[FieldType] = DeriveSchema.gen[FieldType]
}

enum Delimiter {
  case Comma, Semicolon, Tab

  def char: Char = this match {
    case Comma     => ','
    case Semicolon => ';'
    case Tab       => '\t'
  }
}

object Delimiter extends EnumCompanion[Delimiter] {
  given Schema[Delimiter] = DeriveSchema.gen[Delimiter]
}
