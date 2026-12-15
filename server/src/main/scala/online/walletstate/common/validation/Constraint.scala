package online.walletstate.common.validation

import zio.prelude.Validation

import scala.util.matching.Regex

/** How a value type is built from raw input: the rules it checks, in order, and the first one a value breaks. */
trait Constraint[-A, +B] { self =>
  def rules: List[Rule]
  def validate(raw: A): Validation[Rule, B]

  def map[C](f: B => C): Constraint[A, C] = new Constraint[A, C] {
    def rules: List[Rule]                     = self.rules
    def validate(raw: A): Validation[Rule, C] = self.validate(raw).map(f)
  }
}

object Constraint {

  /** Text, normalized first (trimmed by default): required, then length, then an optional named pattern. */
  def text(
      minLength: Int = 1,
      maxLength: Int,
      pattern: Option[(String, Regex)] = None,
      normalize: String => String = _.trim
  ): Constraint[String, String] = new Constraint[String, String] {
    val rules: List[Rule] =
      List(Rule.Required) ++ Option.when(minLength > 1)(Rule.MinLength(minLength)) ++
        List(Rule.MaxLength(maxLength)) ++ pattern.map((name, _) => Rule.Pattern(name))

    def validate(raw: String): Validation[Rule, String] = {
      val value = normalize(raw)
      if (value.isEmpty) Validation.fail(Rule.Required)
      else if (value.length < minLength) Validation.fail(Rule.MinLength(minLength))
      else if (value.length > maxLength) Validation.fail(Rule.MaxLength(maxLength))
      else
        pattern match {
          case Some((name, regex)) if !regex.matches(value) => Validation.fail(Rule.Pattern(name))
          case _                                            => Validation.succeed(value)
        }
    }
  }

  /** A list with a size between `minLength` and `maxLength` (as for text, `minLength` 1 is `required`). */
  def size[A](minLength: Int = 0, maxLength: Int = Int.MaxValue): Constraint[List[A], List[A]] = new Constraint[List[A], List[A]] {
    val rules: List[Rule] =
      (if (minLength == 1) List(Rule.Required) else Option.when(minLength > 1)(Rule.MinLength(minLength)).toList) ++
        Option.when(maxLength < Int.MaxValue)(Rule.MaxLength(maxLength))

    def validate(raw: List[A]): Validation[Rule, List[A]] =
      if (raw.size < minLength) Validation.fail(if (minLength == 1) Rule.Required else Rule.MinLength(minLength))
      else if (raw.size > maxLength) Validation.fail(Rule.MaxLength(maxLength))
      else Validation.succeed(raw)
  }

  /** An integer between `min` and `max`, both included. */
  def range(min: Int, max: Int): Constraint[Int, Int] = new Constraint[Int, Int] {
    val rules: List[Rule]                         = List(Rule.Min(min), Rule.Max(max))
    def validate(raw: Int): Validation[Rule, Int] =
      if (raw < min) Validation.fail(Rule.Min(min))
      else if (raw > max) Validation.fail(Rule.Max(max))
      else Validation.succeed(raw)
  }

  /** An absent value is valid; a present one must satisfy `inner`. */
  def optional[A, B](inner: Constraint[A, B]): Constraint[Option[A], Option[B]] = new Constraint[Option[A], Option[B]] {
    val rules: List[Rule]                                     = inner.rules
    def validate(raw: Option[A]): Validation[Rule, Option[B]] =
      raw.fold(Validation.succeed(Option.empty[B]))(a => inner.validate(a).map(Some(_)))
  }

  def positive[N](using n: Numeric[N]): Constraint[N, N] = number(Rule.Positive)(n.gt(_, n.zero))
  def negative[N](using n: Numeric[N]): Constraint[N, N] = number(Rule.Negative)(n.lt(_, n.zero))
  def nonZero[N](using n: Numeric[N]): Constraint[N, N]  = number(Rule.NonZero)(!n.equiv(_, n.zero))

  /** One of the given values, compared after trimming. */
  def oneOf(values: String*): Constraint[String, String] = new Constraint[String, String] {
    val rules: List[Rule]                               = List(Rule.OneOf(values.toList))
    def validate(raw: String): Validation[Rule, String] =
      if (values.contains(raw.trim)) Validation.succeed(raw.trim) else Validation.fail(Rule.OneOf(values.toList))
  }

  private def number[N](rule: Rule)(holds: N => Boolean): Constraint[N, N] = new Constraint[N, N] {
    val rules: List[Rule]                     = List(rule)
    def validate(raw: N): Validation[Rule, N] = if (holds(raw)) Validation.succeed(raw) else Validation.fail(rule)
  }
}
