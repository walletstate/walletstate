package online.walletstate.wallets.api

import online.walletstate.common.validation.{Constraint, Rule}
import zio.prelude.Validation

import java.time.LocalDate
import scala.util.Try

/** An ISO calendar date sent as text. */
object ApiDates {
  private val Date = Rule.Pattern("date")

  val constraint: Constraint[String, LocalDate] = new Constraint[String, LocalDate] {
    val rules: List[Rule] = List(Date)

    def validate(raw: String): Validation[Rule, LocalDate] =
      Try(LocalDate.parse(raw.trim)).fold(_ => Validation.fail(Date), Validation.succeed(_))
  }

  def parsed(raw: String): Option[LocalDate] = Try(LocalDate.parse(raw.trim)).toOption
}
