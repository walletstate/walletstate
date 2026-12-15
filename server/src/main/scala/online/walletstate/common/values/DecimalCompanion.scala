package online.walletstate.common.values

import io.getquill.MappedEncoding
import online.walletstate.common.validation.{Constraint, Rule}
import zio.prelude.Validation
import zio.schema.Schema

/**
 * The companion of an opaque decimal (money amounts): a plain-text constraint with an optional sign rule and the precision limits (at most 38
 * significant digits, 18 decimal places), the `Schema` as a JSON string (never a number) and the Quill encoders. `holds` decides the sign rule.
 */
abstract class DecimalCompanion[T](sign: Option[Rule], holds: BigDecimal => Boolean)(using ev: BigDecimal =:= T) {
  import DecimalCompanion.*

  val typeName: String = getClass.getSimpleName.stripSuffix("$")

  val constraint: Constraint[String, T] = new Constraint[String, T] {
    val rules: List[Rule] = List(Format) ++ sign ++ List(Precision)

    def validate(raw: String): Validation[Rule, T] = {
      val text = raw.trim
      if (!Plain.matches(text)) Validation.fail(Format)
      else {
        val value = BigDecimal(text)
        if (!holds(value)) Validation.fail(sign.getOrElse(Format))
        else if (value.precision > MaxDigits || value.scale > MaxScale) Validation.fail(Precision)
        else Validation.succeed(ev(value))
      }
    }
  }

  def from(raw: String): Option[T] = constraint.validate(raw).toOption

  /** For values derived from valid ones. */
  def unchecked(value: BigDecimal): T = ev(value)

  extension (t: T) {
    def value: BigDecimal = ev.flip(t)
  }

  given schema: Schema[T] =
    Schema[String].transformOrFail(
      raw => from(raw).toRight(s"Invalid $typeName: $raw"),
      t => Right(ev.flip(t).bigDecimal.toPlainString)
    )

  given encode: MappedEncoding[T, BigDecimal] = MappedEncoding(ev.flip(_))
  given decode: MappedEncoding[BigDecimal, T] = MappedEncoding(ev(_))
}

object DecimalCompanion {
  val MaxDigits: Int = 38
  val MaxScale: Int  = 18

  private val Plain = "^[+-]?[0-9]+(\\.[0-9]+)?$".r

  val Format: Rule    = Rule.Pattern("decimal")
  val Precision: Rule = Rule.Pattern("amount")
}
