package online.walletstate.dashboards.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.{IdCompanion, WalletId}
import online.walletstate.common.validation.{Constraint, Rule}
import online.walletstate.common.values.{EnumCompanion, ValueCompanion}
import online.walletstate.wallets.api.{AccountId, AssetId, FolderId, LedgerFilterQuery, PriceScope, SeriesStep, SubjectId}
import zio.prelude.Validation
import zio.schema.annotation.discriminatorName
import zio.schema.{DeriveSchema, Schema}

opaque type DashboardId = Long
object DashboardId extends IdCompanion[DashboardId]

opaque type DashboardName = String

object DashboardName extends ValueCompanion[String, DashboardName](Constraint.text(maxLength = 64)) {
  given Example[DashboardName] = Example.of("Огляд")
}

opaque type CardTitle = String

object CardTitle extends ValueCompanion[String, CardTitle](Constraint.text(maxLength = 64)) {
  given Example[CardTitle] = Example.of("Чиста вартість")
}

private[dashboards] final class OneOfNumbers(allowed: Int*) extends Constraint[Int, Int] {
  private val rule: Rule                        = Rule.OneOf(allowed.map(_.toString).toList)
  val rules: List[Rule]                         = List(rule)
  def validate(raw: Int): Validation[Rule, Int] = if (allowed.contains(raw)) Validation.succeed(raw) else Validation.fail(rule)
}

/** Columns of 12 a card takes on a wide layout. */
opaque type CardWidth = Int

object CardWidth extends ValueCompanion[Int, CardWidth](OneOfNumbers(3, 4, 6, 8, 12)) {
  given Example[CardWidth] = Example.of(from(4).get)
}

/** Rows a card takes on a wide layout. */
opaque type CardHeight = Int

object CardHeight extends ValueCompanion[Int, CardHeight](Constraint.range(1, 6)) {
  given Example[CardHeight] = Example.of(from(2).get)
}

/** What a card compares its period with. */
enum Comparison {
  case Previous, None
}

object Comparison extends EnumCompanion[Comparison] {
  given Schema[Comparison] = DeriveSchema.gen[Comparison]
}

enum CardSide {
  case Expenses, Income
}

object CardSide extends EnumCompanion[CardSide] {
  given Schema[CardSide] = DeriveSchema.gen[CardSide]
}

enum CardGrouping {
  case Categories, Folders
}

object CardGrouping extends EnumCompanion[CardGrouping] {
  given Schema[CardGrouping] = DeriveSchema.gen[CardGrouping]
}

/** How the ranked rows are drawn: a list with bars, or a pie of their shares. */
enum TopView {
  case Bars, Pie
}

object TopView extends EnumCompanion[TopView] {
  given Schema[TopView] = DeriveSchema.gen[TopView]
}

/** Which sides of the flows a chart draws. */
enum TrendShow {
  case Both, Expenses, Income
}

object TrendShow extends EnumCompanion[TrendShow] {
  given Schema[TrendShow] = DeriveSchema.gen[TrendShow]
}

/** What the inner parts of an allocation are; `Assets` has none, the assets alone. */
enum AllocationGrouping {
  case Types, Accounts, Folders, Assets
}

object AllocationGrouping extends EnumCompanion[AllocationGrouping] {
  given Schema[AllocationGrouping] = DeriveSchema.gen[AllocationGrouping]
}

/** What a card shows, told apart by `type`; a new type is a new case, with no change to stored cards. */
@discriminatorName("type")
sealed trait CardContent

object CardContent {

  /**
   * The net worth of the chosen accounts in up to three currencies; no currency means the wallet's reporting currency, no `prices` means all prices.
   */
  final case class NetWorth(accounts: List[AccountId], folders: List[FolderId], currencies: List[AssetId], prices: Option[PriceScope])
      extends CardContent

  /** A line per chosen account or folder, optionally valued in one currency. */
  final case class Balances(accounts: List[AccountId], folders: List[FolderId], currency: Option[AssetId]) extends CardContent

  /**
   * Income, expenses and result of the filter's period per asset, or all in `currency`; `filter` is stored normalised and here always has a period.
   */
  final case class IncomeExpenses(filter: LedgerFilterQuery, compare: Comparison, currency: Option[AssetId]) extends CardContent

  /**
   * The largest expense or income categories (or top-level folders) of the filter's period, `limit` rows per asset or in `currency`; no view means
   * bars.
   */
  final case class TopCategories(
      filter: LedgerFilterQuery,
      side: CardSide,
      groupBy: CardGrouping,
      limit: Int,
      currency: Option[AssetId],
      view: Option[TopView]
  ) extends CardContent

  /** The `limit` newest entries that match the filter; without a period, of all dates. */
  final case class Entries(filter: LedgerFilterQuery, limit: Int) extends CardContent

  /** The queue of unsorted entries: their number and balance. */
  final case class Unsorted() extends CardContent

  /** Due payments and those of the next `days` days of the chosen deposits and holdings, `limit` rows in all; nothing chosen means all of them. */
  final case class UpcomingPayments(subjects: List[SubjectId], folders: List[FolderId], days: Int, limit: Int) extends CardContent

  /**
   * The net worth of the chosen accounts over time in one currency (none: the reporting one); the period is stored as a preset code or as dates,
   * normalised, and one of them is always there.
   */
  final case class NetWorthTrend(
      accounts: List[AccountId],
      folders: List[FolderId],
      period: Option[String],
      from: Option[String],
      to: Option[String],
      step: Option[SeriesStep],
      currency: Option[AssetId],
      prices: Option[PriceScope]
  ) extends CardContent

  /** Income and expenses of the filter's period per step in one currency (none: the reporting one); `filter` always has a period. */
  final case class IncomeExpensesTrend(filter: LedgerFilterQuery, show: TrendShow, step: Option[SeriesStep], currency: Option[AssetId])
      extends CardContent

  /** What the net worth of the chosen accounts consists of now, in one currency (none: the reporting one): groups and the assets of each. */
  final case class Allocation(
      accounts: List[AccountId],
      folders: List[FolderId],
      groupBy: AllocationGrouping,
      currency: Option[AssetId],
      prices: Option[PriceScope]
  ) extends CardContent

  given Schema[CardContent] = DeriveSchema.gen[CardContent]
}

final case class Card(title: Option[CardTitle], width: CardWidth, height: CardHeight, content: CardContent)

object Card {
  given Schema[Card] = DeriveSchema.gen[Card]
}

/** A dashboard as stored: field names are the column names, so Quill maps it to `dashboards` without a schema. */
final case class Dashboard(id: DashboardId, walletId: WalletId, name: DashboardName, idx: Int, version: Int, cards: List[Card])

object Dashboard {
  val MaxDashboards: Int = 20
  val MaxCards: Int      = 40
  val MaxIds: Int        = 50
  val MaxCurrencies: Int = 3
  val MinTop: Int        = 3
  val MaxTop: Int        = 10
  val MaxSlices: Int     = 8
  val MinRows: Int       = 3
  val MaxRows: Int       = 20
  val FirstVersion: Int  = 1

  val PaymentDays: Constraint[Int, Int] = OneOfNumbers(30, 90, 180, 365)

  /** The dashboards with `id` moved to `index` (past the end means last) and every `idx` renumbered from 0; None when it is not among them. */
  def moved(all: List[Dashboard], id: DashboardId, index: Int): Option[List[Dashboard]] = {
    val ordered = all.sortBy(_.idx)
    ordered.find(_.id == id).map { moving =>
      val rest = ordered.filter(_.id != id)
      val at   = math.min(index, rest.size)
      numbered(rest.take(at) ++ List(moving) ++ rest.drop(at))
    }
  }

  /** The dashboards left after deleting `id`, renumbered from 0. */
  def removed(all: List[Dashboard], id: DashboardId): List[Dashboard] = numbered(all.sortBy(_.idx).filter(_.id != id))

  private def numbered(ordered: List[Dashboard]): List[Dashboard] = ordered.zipWithIndex.map((d, i) => d.copy(idx = i))
}

/** A dashboard as the API shows it: a member never sees the wallet. */
final case class DashboardView(id: DashboardId, name: DashboardName, idx: Int, version: Int, cards: List[Card])

object DashboardView {
  def of(d: Dashboard): DashboardView = DashboardView(d.id, d.name, d.idx, d.version, d.cards)

  given Schema[DashboardView] = DeriveSchema.gen[DashboardView]
}

/** A create body that passed validation. */
final case class NewDashboard(name: DashboardName, cards: List[Card])

/** An update body that passed validation; it applies only to the dashboard at `version`. */
final case class DashboardEdit(version: Int, name: DashboardName, cards: List[Card])
