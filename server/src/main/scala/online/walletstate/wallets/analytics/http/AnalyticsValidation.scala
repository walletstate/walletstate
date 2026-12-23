package online.walletstate.wallets.analytics.http

import online.walletstate.wallets.api.{AssetId, LedgerFilter, LedgerFilterQuery, LedgerFilterValidation, PriceScope, SeriesStep}
import online.walletstate.common.validation.{Constraint, Rule, Validator}
import online.walletstate.wallets.analytics.domain.{ComparePeriod, NetWorthFilter}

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

  private val asset: Constraint[String, AssetId] = LedgerFilterValidation.idOf(AssetId)

  private val currency: Validator[CurrencyQuery, Option[AssetId]] =
    Validator.field("in", (q: CurrencyQuery) => q.in, Constraint.optional(asset))

  private val series: Validator[SeriesQuery, (Option[SeriesStep], Option[AssetId])] =
    Validator(
      Validator.field("step", (q: SeriesQuery) => q.step, Constraint.optional(SeriesStep.constraint)),
      Validator.field("in", (q: SeriesQuery) => q.in, Constraint.optional(asset))
    )((step, in) => (step, in))

  /** The ledger filter, the comparison and the currency, every violation of all together. */
  val categories: Validator[CategoriesQuery, (LedgerFilter, Option[ComparePeriod], Option[AssetId])] =
    Validator(
      LedgerFilterValidation.filter.contramap[CategoriesQuery](_.filter),
      comparison.contramap[CategoriesQuery](_.compare),
      currency.contramap[CategoriesQuery](_.currency)
    )((filter, compare, in) => (filter, compare, in))

  /** The ledger filter, the step and the currency. */
  val incomeExpenses: Validator[IncomeExpensesRequest, (LedgerFilter, Option[SeriesStep], Option[AssetId])] =
    Validator(
      LedgerFilterValidation.filter.contramap[IncomeExpensesRequest](_.filter),
      series.contramap[IncomeExpensesRequest](_.series)
    )((filter, chosen) => (filter, chosen._1, chosen._2))

  // The net worth takes the period and the accounts of the ledger filter and nothing else, so they are checked by its rules.
  private def asFilter(q: NetWorthQuery): LedgerFilterQuery =
    LedgerFilterQuery(None, q.period, q.from, q.to, Nil, q.account, Nil, Nil, Nil, q.folder, Nil, None, None)

  private val priceScope: Validator[NetWorthQuery, PriceScope] =
    Validator.field("prices", (q: NetWorthQuery) => q.prices, Constraint.optional(PriceScope.parameter).map(_.getOrElse(PriceScope.All)))

  /** The period, the accounts and folders, the step, the currency and the price source. */
  val netWorth: Validator[NetWorthRequest, (NetWorthFilter, Option[SeriesStep], Option[AssetId])] =
    Validator(
      LedgerFilterValidation.filter.contramap[NetWorthRequest](r => asFilter(r.query)),
      series.contramap[NetWorthRequest](_.series),
      priceScope.contramap[NetWorthRequest](_.query)
    )((filter, chosen, prices) => (NetWorthFilter(filter.period, filter.accounts, filter.folders, prices), chosen._1, chosen._2))
}
