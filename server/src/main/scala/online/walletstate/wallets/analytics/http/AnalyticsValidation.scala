package online.walletstate.wallets.analytics.http

import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.wallets.analytics.domain.ComparePeriod
import online.walletstate.wallets.entries.domain.LedgerFilter
import online.walletstate.wallets.entries.http.LedgerFilterValidation

object AnalyticsValidation {

  private val previous = "previous"

  private def has(raw: Option[String]): Boolean = raw.isDefined

  private val comparison: Validator[CompareQuery, Option[ComparePeriod]] =
    Validator(
      Validator.field("compare", (q: CompareQuery) => q.compare, Constraint.optional(Constraint.oneOf(previous))),
      Validator.field("compareFrom", (q: CompareQuery) => q.compareFrom, Constraint.optional(LedgerFilterValidation.dateConstraint)),
      Validator.field("compareTo", (q: CompareQuery) => q.compareTo, Constraint.optional(LedgerFilterValidation.dateConstraint))
    ) { (compare, from, to) =>
      compare.map(_ => ComparePeriod.Previous).orElse(from.zip(to).map(ComparePeriod.Dates.apply))
    }
      .ensure[CompareQuery]("compareFrom", Rule.Conflicts("compare"))(q => !(has(q.compare) && has(q.compareFrom)))
      .ensure[CompareQuery]("compareTo", Rule.Conflicts("compare"))(q => !(has(q.compare) && has(q.compareTo)))
      .ensure[CompareQuery]("compareFrom", Rule.Required)(q => has(q.compareFrom) || !has(q.compareTo))
      .ensure[CompareQuery]("compareTo", Rule.Required)(q => has(q.compareTo) || !has(q.compareFrom))
      .ensure[CompareQuery]("compareTo", Rule.NotBefore("compareFrom"))(q =>
        (for {
          f <- q.compareFrom.flatMap(LedgerFilterValidation.dateConstraint.validate(_).toOption)
          t <- q.compareTo.flatMap(LedgerFilterValidation.dateConstraint.validate(_).toOption)
        } yield !f.isAfter(t)).getOrElse(true)
      )

  /** The ledger filter and the comparison, every violation of both together. */
  val categories: Validator[CategoriesQuery, (LedgerFilter, Option[ComparePeriod])] =
    Validator(
      LedgerFilterValidation.filter.contramap[CategoriesQuery](_.filter),
      comparison.contramap[CategoriesQuery](_.compare)
    )((filter, compare) => (filter, compare))
}
