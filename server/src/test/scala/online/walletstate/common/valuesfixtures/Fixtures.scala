package online.walletstate.common.valuesfixtures

import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import zio.schema.{DeriveSchema, Schema}

opaque type Label = String
object Label extends ValueCompanion[String, Label](Constraint.text(maxLength = 5, normalize = _.trim.toLowerCase))

opaque type Level = Int
object Level extends ValueCompanion[Int, Level](Constraint.range(0, 3))

enum Shade {
  case Light, Dark
}

object Shade extends EnumCompanion[Shade] {
  given Schema[Shade] = DeriveSchema.gen[Shade]
}
