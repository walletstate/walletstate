package online.walletstate.dashboards.http

import online.walletstate.dashboards.domain.{AllocationGrouping, CardGrouping, CardSide, Comparison, RatioGoal, RatioShow, TopView, TrendShow}
import online.walletstate.wallets.api.{AccountId, AssetId, FolderId, SubjectId}
import zio.schema.annotation.{caseName, discriminatorName, optionalField}
import zio.schema.{DeriveSchema, Schema}

/**
 * A list the client must send. The JSON codec reads an omitted list as an empty one, which would erase cards or widen a card to every account: here
 * an omitted field is kept apart (`omitted`) so the validator can refuse it, while an explicit `[]` is a valid empty list. In the generated client it
 * is still a required array.
 */
final case class RequiredList[A](values: Option[List[A]])

object RequiredList {
  def of[A](values: List[A]): RequiredList[A] = RequiredList(Some(values))
  def omitted[A]: RequiredList[A]             = RequiredList(None)

  given [A: Schema]: Schema[RequiredList[A]] = Schema.list[A].transform(of, _.values.getOrElse(Nil))
}

/** The ledger filter of a card, with the names of its query parameters; the lists must be sent, an empty one meaning a dimension that is not set. */
final case class LedgerFilterBody(
    q: Option[String],
    period: Option[String],
    from: Option[String],
    to: Option[String],
    @optionalField kind: RequiredList[String] = RequiredList.omitted,
    @optionalField account: RequiredList[String] = RequiredList.omitted,
    @optionalField category: RequiredList[String] = RequiredList.omitted,
    @optionalField asset: RequiredList[String] = RequiredList.omitted,
    @optionalField subject: RequiredList[String] = RequiredList.omitted,
    @optionalField folder: RequiredList[String] = RequiredList.omitted,
    @optionalField tag: RequiredList[String] = RequiredList.omitted,
    amountMin: Option[String],
    amountMax: Option[String]
)

object LedgerFilterBody {
  given Schema[LedgerFilterBody] = DeriveSchema.gen[LedgerFilterBody]
}

final case class RatioPartBody(show: RatioShow, filter: LedgerFilterBody, name: Option[String])

object RatioPartBody {
  given Schema[RatioPartBody] = DeriveSchema.gen[RatioPartBody]
}

final case class RatioWholeBody(show: CardSide, filter: LedgerFilterBody, name: Option[String])

object RatioWholeBody {
  given Schema[RatioWholeBody] = DeriveSchema.gen[RatioWholeBody]
}

/** What a card shows, as the client sends it. */
@discriminatorName("type")
sealed trait CardContentBody

object CardContentBody {
  @caseName("NetWorth") final case class NetWorthBody(
      @optionalField accounts: RequiredList[AccountId] = RequiredList.omitted,
      @optionalField folders: RequiredList[FolderId] = RequiredList.omitted,
      @optionalField currencies: RequiredList[AssetId] = RequiredList.omitted,
      prices: Option[String]
  ) extends CardContentBody

  @caseName("Balances") final case class BalancesBody(
      @optionalField accounts: RequiredList[AccountId] = RequiredList.omitted,
      @optionalField folders: RequiredList[FolderId] = RequiredList.omitted,
      currency: Option[AssetId]
  ) extends CardContentBody

  @caseName("IncomeExpenses") final case class IncomeExpensesBody(
      filter: LedgerFilterBody,
      compare: Comparison,
      currency: Option[AssetId],
      ownPeriod: Option[Boolean]
  ) extends CardContentBody

  @caseName("TopCategories") final case class TopCategoriesBody(
      filter: LedgerFilterBody,
      side: CardSide,
      groupBy: CardGrouping,
      limit: Int,
      currency: Option[AssetId],
      view: Option[TopView],
      ownPeriod: Option[Boolean]
  ) extends CardContentBody

  @caseName("Entries") final case class EntriesBody(filter: LedgerFilterBody, limit: Int, ownPeriod: Option[Boolean]) extends CardContentBody

  @caseName("Unsorted") final case class UnsortedBody() extends CardContentBody

  @caseName("UpcomingPayments") final case class UpcomingPaymentsBody(
      @optionalField subjects: RequiredList[SubjectId] = RequiredList.omitted,
      @optionalField folders: RequiredList[FolderId] = RequiredList.omitted,
      days: Int,
      limit: Int
  ) extends CardContentBody

  @caseName("NetWorthTrend") final case class NetWorthTrendBody(
      @optionalField accounts: RequiredList[AccountId] = RequiredList.omitted,
      @optionalField folders: RequiredList[FolderId] = RequiredList.omitted,
      period: Option[String],
      from: Option[String],
      to: Option[String],
      step: Option[String],
      currency: Option[AssetId],
      prices: Option[String],
      ownPeriod: Option[Boolean]
  ) extends CardContentBody

  @caseName("IncomeExpensesTrend") final case class IncomeExpensesTrendBody(
      filter: LedgerFilterBody,
      show: TrendShow,
      step: Option[String],
      currency: Option[AssetId],
      ownPeriod: Option[Boolean]
  ) extends CardContentBody

  @caseName("Allocation") final case class AllocationBody(
      @optionalField accounts: RequiredList[AccountId] = RequiredList.omitted,
      @optionalField folders: RequiredList[FolderId] = RequiredList.omitted,
      groupBy: AllocationGrouping,
      currency: Option[AssetId],
      prices: Option[String]
  ) extends CardContentBody

  @caseName("MoneyFlow") final case class MoneyFlowBody(
      filter: LedgerFilterBody,
      groupBy: CardGrouping,
      limit: Int,
      currency: Option[AssetId],
      ownPeriod: Option[Boolean]
  ) extends CardContentBody

  @caseName("Ratio") final case class RatioBody(
      part: RatioPartBody,
      whole: RatioWholeBody,
      withoutPartSubjects: Option[Boolean],
      goal: Option[RatioGoal],
      period: Option[String],
      from: Option[String],
      to: Option[String],
      currency: Option[AssetId],
      ownPeriod: Option[Boolean]
  ) extends CardContentBody

  /** In a change of a dashboard: the card stored at `place` of the version being replaced, kept as it is; `storedType` is ignored. */
  @caseName("Unsupported") final case class UnsupportedBody(place: Int, storedType: Option[String]) extends CardContentBody

  given Schema[CardContentBody] = DeriveSchema.gen[CardContentBody]
}

final case class CardBody(title: Option[String], width: Int, height: Int, content: CardContentBody)

object CardBody {
  given Schema[CardBody] = DeriveSchema.gen[CardBody]
}

/** The body of `POST /api/dashboards`. */
final case class CreateDashboardBody(name: String, cards: List[CardBody])

object CreateDashboardBody {
  given Schema[CreateDashboardBody] = DeriveSchema.gen[CreateDashboardBody]
}

/** The body of `PUT /api/dashboards/{dashboardId}`. */
final case class UpdateDashboardBody(version: Int, name: String, @optionalField cards: RequiredList[CardBody] = RequiredList.omitted)

object UpdateDashboardBody {
  given Schema[UpdateDashboardBody] = DeriveSchema.gen[UpdateDashboardBody]
}

/** The body of `POST /api/dashboards/{dashboardId}/move`. */
final case class MoveDashboardBody(index: Int)

object MoveDashboardBody {
  given Schema[MoveDashboardBody] = DeriveSchema.gen[MoveDashboardBody]
}
