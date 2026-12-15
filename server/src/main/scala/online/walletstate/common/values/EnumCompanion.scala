package online.walletstate.common.values

import online.walletstate.common.validation.Constraint

/** The companion of an enum of plain cases: its `Constraint` over the case names. The Quill encoders come from `WalletStateQuill`. */
abstract class EnumCompanion[E] {
  def values: Array[E]
  def valueOf(name: String): E

  val typeName: String = getClass.getSimpleName.stripSuffix("$")

  def name(e: E): String = e.toString

  lazy val constraint: Constraint[String, E] = Constraint.oneOf(values.map(_.toString).toIndexedSeq*).map(valueOf)

  given companion: EnumCompanion[E] = this
}
