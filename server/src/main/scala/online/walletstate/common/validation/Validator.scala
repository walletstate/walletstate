package online.walletstate.common.validation

import zio.*
import zio.prelude.Validation

/** What an endpoint documents about its body's validation (`fields`) and how the routes run it. */
trait BodyValidator[-R, -In, +Out] {

  /** Every violation the body's fields can produce; list elements are written `name[]`. */
  def fields: List[FieldViolation]

  def validate(in: In): ZIO[R, ValidationFailed, Out]
}

/** Turns a request body into a valid command, reporting every invalid field at once. */
final case class Validator[-In, +Out](fields: List[FieldViolation], run: In => Validation[FieldViolation, Out]) extends BodyValidator[Any, In, Out] {

  def validate(in: In): IO[ValidationFailed, Out] = ZIO.fromEither(run(in).toEither).mapError(errors => ValidationFailed(errors.toList))

  /** The same rules over a part of a larger input; violations keep their names, so the part's fields sit beside the others. */
  def contramap[In2](get: In2 => In): Validator[In2, Out] = Validator(fields, in => run(get(in)))

  /** A rule over several fields, reported on `field` when `holds` is false, together with the other violations. */
  def ensure[In1 <: In](field: String, rule: Rule)(holds: In1 => Boolean): Validator[In1, Out] =
    Validator(
      fields :+ FieldViolation(field, rule),
      (in: In1) => Validation.validateWith(run(in), Validator.check(holds(in), field, rule))((out, _) => out)
    )

  /** A rule that needs an effect (a lookup), reported like `ensure`; the other rules still run when it fails. */
  def ensureZIO[R, In1 <: In](field: String, rule: Rule)(holds: In1 => URIO[R, Boolean]): EffectfulValidator[R, In1, Out] =
    EffectfulValidator[Any, In1, Out](fields, in => ZIO.succeed(run(in))).ensureZIO(field, rule)(holds)
}

/** A validator with at least one effectful rule; built from a `Validator` with `ensureZIO`. */
final case class EffectfulValidator[-R, -In, +Out](fields: List[FieldViolation], run: In => URIO[R, Validation[FieldViolation, Out]])
    extends BodyValidator[R, In, Out] {

  def validate(in: In): ZIO[R, ValidationFailed, Out] =
    run(in).flatMap(result => ZIO.fromEither(result.toEither).mapError(errors => ValidationFailed(errors.toList)))

  def ensure[In1 <: In](field: String, rule: Rule)(holds: In1 => Boolean): EffectfulValidator[R, In1, Out] =
    EffectfulValidator(
      fields :+ FieldViolation(field, rule),
      (in: In1) => run(in).map(Validation.validateWith(_, Validator.check(holds(in), field, rule))((out, _) => out))
    )

  def ensureZIO[R1 <: R, In1 <: In](field: String, rule: Rule)(holds: In1 => URIO[R1, Boolean]): EffectfulValidator[R1, In1, Out] =
    EffectfulValidator(
      fields :+ FieldViolation(field, rule),
      (in: In1) => (run(in) <*> holds(in)).map((result, ok) => Validation.validateWith(result, Validator.check(ok, field, rule))((out, _) => out))
    )
}

object Validator {

  /** A value taken from the input as it is. */
  def pass[In, A](get: In => A): Validator[In, A] = Validator(Nil, in => Validation.succeed(get(in)))

  def field[In, A, B](name: String, get: In => A, constraint: Constraint[A, B]): Validator[In, B] =
    Validator(constraint.rules.map(FieldViolation(name, _)), in => constraint.validate(get(in)).mapError(FieldViolation(name, _)))

  /** A nested object: its violations are reported under `name.` (`period.from`). */
  def nested[In, A, B](name: String, get: In => A, inner: Validator[A, B]): Validator[In, B] =
    Validator(inner.fields.map(under(name)), in => inner.run(get(in)).mapError(under(name)))

  /** An optional nested object: absent is valid; violations of a present one are reported under `name.`. */
  def nestedOption[In, A, B](name: String, get: In => Option[A], inner: Validator[A, B]): Validator[In, Option[B]] =
    Validator(
      inner.fields.map(under(name)),
      in => get(in).fold(Validation.succeed(Option.empty[B]))(a => inner.run(a).mapError(under(name)).map(Some(_)))
    )

  /** Each element of a list: violations of element `i` are reported under `name[i]` (`postings[2].amount`). */
  def each[In, A, B](name: String, get: In => List[A], item: Validator[A, B]): Validator[In, List[B]] =
    Validator(
      item.fields.map(under(s"$name[]")),
      in => Validation.validateAll(get(in).zipWithIndex.map((a, i) => item.run(a).mapError(under(s"$name[$i]")))).map(_.toList)
    )

  /** Each value of a list of plain values: violations reported as `name[i]`. */
  def eachValue[In, A, B](name: String, get: In => List[A], constraint: Constraint[A, B]): Validator[In, List[B]] =
    each(name, get, field("", identity[A], constraint))

  /** No two elements share a key: the later one is reported as `name[i]` (plus `suffix`, e.g. `.key`) with `Rule.Unique`. */
  def unique[In, A, K](name: String, get: In => List[A], key: A => K, suffix: String = ""): Validator[In, Unit] =
    Validator(
      List(FieldViolation(s"$name[]$suffix", Rule.Unique)),
      in => {
        val keys       = get(in).map(key)
        val duplicates = keys.zipWithIndex.collect { case (k, i) if keys.indexOf(k) < i => FieldViolation(s"$name[$i]$suffix", Rule.Unique) }
        Validation.validateAll(duplicates.map(Validation.fail(_))).unit
      }
    )

  def apply[In, A, Out](a: Validator[In, A])(f: A => Out): Validator[In, Out] =
    Validator(a.fields, in => a.run(in).map(f))

  def apply[In, A, B, Out](a: Validator[In, A], b: Validator[In, B])(f: (A, B) => Out): Validator[In, Out] =
    Validator(a.fields ++ b.fields, in => Validation.validateWith(a.run(in), b.run(in))(f))

  def apply[In, A, B, C, Out](a: Validator[In, A], b: Validator[In, B], c: Validator[In, C])(f: (A, B, C) => Out): Validator[In, Out] =
    Validator(a.fields ++ b.fields ++ c.fields, in => Validation.validateWith(a.run(in), b.run(in), c.run(in))(f))

  def apply[In, A, B, C, D, Out](a: Validator[In, A], b: Validator[In, B], c: Validator[In, C], d: Validator[In, D])(
      f: (A, B, C, D) => Out
  ): Validator[In, Out] =
    Validator(a.fields ++ b.fields ++ c.fields ++ d.fields, in => Validation.validateWith(a.run(in), b.run(in), c.run(in), d.run(in))(f))

  def apply[In, A, B, C, D, E, Out](
      a: Validator[In, A],
      b: Validator[In, B],
      c: Validator[In, C],
      d: Validator[In, D],
      e: Validator[In, E]
  )(build: (A, B, C, D, E) => Out): Validator[In, Out] =
    Validator(
      a.fields ++ b.fields ++ c.fields ++ d.fields ++ e.fields,
      in => Validation.validateWith(a.run(in), b.run(in), c.run(in), d.run(in), e.run(in))(build)
    )

  def apply[In, A, B, C, D, E, F, Out](
      a: Validator[In, A],
      b: Validator[In, B],
      c: Validator[In, C],
      d: Validator[In, D],
      e: Validator[In, E],
      f: Validator[In, F]
  )(build: (A, B, C, D, E, F) => Out): Validator[In, Out] =
    Validator(
      a.fields ++ b.fields ++ c.fields ++ d.fields ++ e.fields ++ f.fields,
      in => Validation.validateWith(a.run(in), b.run(in), c.run(in), d.run(in), e.run(in), f.run(in))(build)
    )

  def apply[In, A, B, C, D, E, F, G, Out](
      a: Validator[In, A],
      b: Validator[In, B],
      c: Validator[In, C],
      d: Validator[In, D],
      e: Validator[In, E],
      f: Validator[In, F],
      g: Validator[In, G]
  )(build: (A, B, C, D, E, F, G) => Out): Validator[In, Out] =
    Validator(
      a.fields ++ b.fields ++ c.fields ++ d.fields ++ e.fields ++ f.fields ++ g.fields,
      in => Validation.validateWith(a.run(in), b.run(in), c.run(in), d.run(in), e.run(in), f.run(in), g.run(in))(build)
    )

  def apply[In, A, B, C, D, E, F, G, H, Out](
      a: Validator[In, A],
      b: Validator[In, B],
      c: Validator[In, C],
      d: Validator[In, D],
      e: Validator[In, E],
      f: Validator[In, F],
      g: Validator[In, G],
      h: Validator[In, H]
  )(build: (A, B, C, D, E, F, G, H) => Out): Validator[In, Out] =
    Validator(
      a.fields ++ b.fields ++ c.fields ++ d.fields ++ e.fields ++ f.fields ++ g.fields ++ h.fields,
      in => Validation.validateWith(a.run(in), b.run(in), c.run(in), d.run(in), e.run(in), f.run(in), g.run(in), h.run(in))(build)
    )

  private[validation] def check(ok: Boolean, field: String, rule: Rule): Validation[FieldViolation, Unit] =
    if (ok) Validation.unit else Validation.fail(FieldViolation(field, rule))

  private def under(prefix: String)(v: FieldViolation): FieldViolation =
    v.copy(field = if (v.field.isEmpty) prefix else if (v.field.startsWith("[")) prefix + v.field else s"$prefix.${v.field}")
}
