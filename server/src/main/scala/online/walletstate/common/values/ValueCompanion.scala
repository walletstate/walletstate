package online.walletstate.common.values

import io.getquill.MappedEncoding
import online.walletstate.common.validation.Constraint
import zio.schema.Schema

/** The companion of an opaque value type built through a `Constraint`: construction, access, `Schema` and the Quill encoders. */
abstract class ValueCompanion[R, T](val constraint: Constraint[R, T])(using ev: R =:= T) {

  val typeName: String = getClass.getSimpleName.stripSuffix("$")

  def from(raw: R): Option[T] = constraint.validate(raw).toOption

  extension (t: T) {
    def value: R = ev.flip(t)
  }

  given schema(using raw: Schema[R]): Schema[T] =
    raw.transformOrFail(r => from(r).toRight(s"Invalid $typeName: $r"), t => Right(ev.flip(t)))

  given encode: MappedEncoding[T, R] = MappedEncoding(ev.flip(_))
  given decode: MappedEncoding[R, T] =
    MappedEncoding(r => from(r).getOrElse(throw new IllegalStateException(s"Invalid stored $typeName: $r")))
}
