package online.walletstate.common.validation

import zio.schema.annotation.{caseName, discriminatorName}
import zio.schema.{DeriveSchema, Schema}

/** A rule a field value breaks; kinds and parameter names follow Angular Signal Forms validation errors. */
@discriminatorName("kind")
sealed trait Rule

object Rule {
  @caseName("required") case object Required                        extends Rule
  @caseName("minLength") final case class MinLength(minLength: Int) extends Rule
  @caseName("maxLength") final case class MaxLength(maxLength: Int) extends Rule

  /** `format` names the expected shape (`username`, `ticker`); the client explains it. */
  @caseName("pattern") final case class Pattern(format: String)   extends Rule
  @caseName("min") final case class Min(min: Int)                 extends Rule
  @caseName("max") final case class Max(max: Int)                 extends Rule
  @caseName("unique") case object Unique                          extends Rule
  @caseName("positive") case object Positive                      extends Rule
  @caseName("negative") case object Negative                      extends Rule
  @caseName("nonZero") case object NonZero                        extends Rule
  @caseName("oneOf") final case class OneOf(values: List[String]) extends Rule

  /** The value must equal the value of `field` (a rule over two fields). */
  @caseName("matches") final case class Matches(field: String) extends Rule

  /** The value must not be given together with `field`. */
  @caseName("conflicts") final case class Conflicts(field: String) extends Rule

  /** The value must not be less than the value of `field`. */
  @caseName("notBefore") final case class NotBefore(field: String) extends Rule

  given Schema[Rule] = DeriveSchema.gen[Rule]
}

final case class FieldViolation(field: String, rule: Rule)

object FieldViolation {
  given Schema[FieldViolation] = DeriveSchema.gen[FieldViolation]
}
