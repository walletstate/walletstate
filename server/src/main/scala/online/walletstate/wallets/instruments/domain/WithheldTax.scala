package online.walletstate.wallets.instruments.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.{Constraint, Rule}
import online.walletstate.common.values.{DecimalCompanion, ValueCompanion}

import zio.prelude.Validation
import zio.schema.{DeriveSchema, Schema}

import java.math.{BigDecimal as JBigDecimal, RoundingMode}
import online.walletstate.wallets.accounts.domain.Account
import online.walletstate.wallets.api.{AccountId, AccountType}

/** A percentage with at most four decimal places between two bounds; the rule of the bound a value breaks is the one reported. */
private[wallets] object Percent {
  private val Plain = "^[+-]?[0-9]+(\\.[0-9]+)?$".r

  def constraint[T](lower: Rule, lowerOk: BigDecimal => Boolean, upper: Rule, upperOk: BigDecimal => Boolean)(
      make: BigDecimal => T
  ): Constraint[String, T] = new Constraint[String, T] {
    val rules: List[Rule] = List(DecimalCompanion.Format, lower, upper, Rule.Pattern("percent"))

    def validate(raw: String): Validation[Rule, T] = {
      val text = raw.trim
      if (!Plain.matches(text)) Validation.fail(DecimalCompanion.Format)
      else {
        val value = BigDecimal(text)
        if (!lowerOk(value)) Validation.fail(lower)
        else if (!upperOk(value)) Validation.fail(upper)
        else if (value.bigDecimal.stripTrailingZeros.scale > 4) Validation.fail(Rule.Pattern("percent"))
        else Validation.succeed(make(value))
      }
    }
  }
}

/** A tax rate in percent, above 0 and below 100; JSON string. */
opaque type TaxRate = BigDecimal

object TaxRate extends DecimalCompanion[TaxRate](None, _ => true) {
  override val constraint: Constraint[String, TaxRate] =
    Percent.constraint(Rule.Positive, _.signum > 0, Rule.Max(100), _ < 100)(unchecked)

  given Example[TaxRate] = Example.of(BigDecimal("18"))
}

/** An amount of a tax of a recorded payment: not negative; JSON string. */
opaque type TaxAmount = BigDecimal

object TaxAmount extends DecimalCompanion[TaxAmount](Some(Rule.Min(0)), _.signum >= 0) {
  given Example[TaxAmount] = Example.of(BigDecimal("25.68"))
}

opaque type TaxName = String

object TaxName extends ValueCompanion[String, TaxName](Constraint.text(maxLength = 64)) {
  given Example[TaxName] = Example.of("ПДФО")
}

/** A tax withheld from an income payment, posted to the expense `account`. */
final case class WithheldTax(name: TaxName, rate: TaxRate, account: AccountId)

object WithheldTax {
  val Max: Int = 5

  private val Hundred = JBigDecimal.valueOf(100)

  /** The taxes of a gross amount, in the order of `taxes`, each rounded half-up to `scale`. */
  def of(taxes: List[WithheldTax], gross: JBigDecimal, scale: Int): List[JBigDecimal] =
    taxes.map(t => gross.multiply(t.rate.value.bigDecimal).divide(Hundred, scale, RoundingMode.HALF_UP))

  def netOf(gross: JBigDecimal, taxes: List[JBigDecimal]): JBigDecimal = taxes.foldLeft(gross)(_.subtract(_))

  def fits(value: JBigDecimal, scale: Int): Boolean = value.stripTrailingZeros.scale <= scale

  /** The first field of a payment with `expected` taxes whose amount is not valid in an asset of `scale`. */
  def invalidAmount(expected: Int, scale: Int, gross: JBigDecimal, taxes: List[JBigDecimal]): Option[String] =
    if (taxes.size != expected) Some("taxes")
    else if (!fits(gross, scale)) Some("gross")
    else taxes.indexWhere(!fits(_, scale)) match {
      case -1 => Option.when(netOf(gross, taxes).signum <= 0)("gross")
      case i  => Some(s"taxes[$i]")
    }

  /** The first field that does not name an active account of its type: `Income` for the income, `Expense` for a tax. */
  def invalidAccount(income: AccountId, taxes: List[WithheldTax], known: Map[AccountId, Account]): Option[String] = {
    def active(id: AccountId, tpe: AccountType): Boolean = known.get(id).exists(a => a.isActive && a.`type` == tpe)
    if (!active(income, AccountType.Income)) Some("incomeAccount")
    else taxes.indexWhere(t => !active(t.account, AccountType.Expense)) match {
      case -1 => None
      case i  => Some(s"taxes[$i].account")
    }
  }

  given Schema[WithheldTax] = DeriveSchema.gen[WithheldTax]
}
