package online.walletstate.common.validation

import online.walletstate.common.errors.{Example, Invalid}
import zio.schema.{DeriveSchema, Schema}

/** Request fields that break their rules; business errors are separate codes. */
final case class ValidationFailed(fields: List[FieldViolation]) extends Invalid {
  def message: String = fields.map(_.field).distinct.mkString("Invalid fields: ", ", ", "")
}

object ValidationFailed {
  given Schema[ValidationFailed]  = DeriveSchema.gen[ValidationFailed]
  given Example[ValidationFailed] = Example.of(ValidationFailed(List(FieldViolation("name", Rule.Required))))
}
