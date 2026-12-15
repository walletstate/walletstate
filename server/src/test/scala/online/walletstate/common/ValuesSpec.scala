package online.walletstate.common

import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.valuesfixtures.*
import online.walletstate.common.validation.Constraint
import zio.schema.codec.JsonCodec
import zio.schema.Schema
import zio.test.*

object ValuesSpec extends ZIOSpecDefault {

  private val quill = new WalletStateQuill(null)

  private def decodes[A](json: String)(using schema: Schema[A]) = JsonCodec.jsonCodec(schema).decodeJson(json)

  def spec = suite("Value and enum companions")(
    suite("ValueCompanion")(
      test("from builds a normalized value and rejects a broken one") {
        assertTrue(Label.from(" Ab ").map(_.value).contains("ab"), Label.from("toolong").isEmpty, Label.from(" ").isEmpty, Level.from(4).isEmpty)
      },
      test("the constraint is the one it was built from") {
        assertTrue(Label.constraint.rules == Constraint.text(maxLength = 5).rules)
      },
      test("Schema decodes a valid value and names the type when it fails") {
        assertTrue(
          decodes[Label]("\"ab\"").map(_.value) == Right("ab"),
          decodes[Level]("2").map(_.value) == Right(2),
          decodes[Label]("\"toolong\"").left.exists(_.contains("Invalid Label: toolong"))
        )
      },
      test("the encoders round trip and a stored value breaking the constraint is a defect") {
        val label = Label.from("ab").get
        assertTrue(
          Label.decode.f(Label.encode.f(label)) == label,
          Level.encode.f(Level.from(3).get) == 3,
          scala.util.Try(Label.decode.f("toolong")).failed.toOption.exists(_.isInstanceOf[IllegalStateException])
        )
      }
    ),
    suite("EnumCompanion")(
      test("the constraint accepts the case names only") {
        assertTrue(
          Shade.constraint.validate("Dark").toOption.contains(Shade.Dark),
          Shade.constraint.validate("dark").toOption.isEmpty
        )
      },
      test("the encoders round trip through the case name") {
        assertTrue(
          quill.enumEncode[Shade].f(Shade.Light) == "Light",
          Shade.values.forall(s => quill.enumDecode[Shade].f(quill.enumEncode[Shade].f(s)) == s)
        )
      },
      test("a stored name that is not a case is a defect naming the enum") {
        val failure = scala.util.Try(quill.enumDecode[Shade].f("Grey")).failed.toOption
        assertTrue(
          failure.exists(_.isInstanceOf[IllegalStateException]),
          failure.exists(_.getMessage == "Invalid stored Shade: Grey")
        )
      }
    )
  )
}
