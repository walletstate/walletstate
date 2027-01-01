package online.walletstate.wallets.api

import online.walletstate.common.validation.{Constraint, Rule}
import zio.prelude.Validation

import java.time.{Instant, LocalDate}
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

/** An ISO instant sent as text. */
object ApiInstants {
  private val Pattern = Rule.Pattern("instant")

  val constraint: Constraint[String, Instant] = new Constraint[String, Instant] {
    val rules: List[Rule] = List(Pattern)

    def validate(raw: String): Validation[Rule, Instant] =
      Try(Instant.parse(raw.trim)).fold(_ => Validation.fail(Pattern), Validation.succeed(_))
  }

  def parsed(raw: String): Option[Instant] = Try(Instant.parse(raw.trim)).toOption
}
