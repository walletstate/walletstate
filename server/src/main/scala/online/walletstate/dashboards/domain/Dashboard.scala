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

/** What a member calls one of the two sums of a ratio. */
opaque type SumName = String

object SumName extends ValueCompanion[String, SumName](Constraint.text(maxLength = 64)) {
  given Example[SumName] = Example.of("Пасивний дохід")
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
  case Categories, Folders, FoldersAndCategories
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

/** Which sides of the flows a chart draws; `Result` is income minus expenses. */
enum TrendShow {
  case Both, Expenses, Income, Result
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

/** What the first sum of a ratio counts; `Result` is income minus expenses. */
enum RatioShow {
  case Income, Expenses, Result
}

object RatioShow extends EnumCompanion[RatioShow] {
  given Schema[RatioShow] = DeriveSchema.gen[RatioShow]
}

/** Whether a ratio should stay at or below its goal, or reach it. */
enum GoalKind {
  case AtMost, AtLeast
}

object GoalKind extends EnumCompanion[GoalKind] {
  given Schema[GoalKind] = DeriveSchema.gen[GoalKind]
}

final case class RatioGoal(kind: GoalKind, percent: Int)

object RatioGoal {
  given Schema[RatioGoal] = DeriveSchema.gen[RatioGoal]
}

/** The sum a ratio compares; `filter` never has a period. */
final case class RatioPart(show: RatioShow, filter: LedgerFilterQuery, name: Option[SumName])

object RatioPart {
  given Schema[RatioPart] = DeriveSchema.gen[RatioPart]
}

/** The sum a ratio compares with; `filter` never has a period. */
final case class RatioWhole(show: CardSide, filter: LedgerFilterQuery, name: Option[SumName])

object RatioWhole {
  given Schema[RatioWhole] = DeriveSchema.gen[RatioWhole]
}

/**
 * What a card shows, told apart by `type`; a new type is a new case, with no change to stored cards. A card with `ownPeriod` keeps its own period and
 * step when a member chooses common ones for the dashboard; none means it takes the common ones.
 */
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
  final case class IncomeExpenses(filter: LedgerFilterQuery, compare: Comparison, currency: Option[AssetId], ownPeriod: Option[Boolean])
      extends CardContent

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
      view: Option[TopView],
      ownPeriod: Option[Boolean]
  ) extends CardContent

  /** The `limit` newest entries that match the filter; without a period, of all dates. */
  final case class Entries(filter: LedgerFilterQuery, limit: Int, ownPeriod: Option[Boolean]) extends CardContent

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
      prices: Option[PriceScope],
      ownPeriod: Option[Boolean]
  ) extends CardContent

  /** Income and expenses of the filter's period per step in one currency (none: the reporting one); `filter` always has a period. */
  final case class IncomeExpensesTrend(
      filter: LedgerFilterQuery,
      show: TrendShow,
      step: Option[SeriesStep],
      currency: Option[AssetId],
      ownPeriod: Option[Boolean]
  ) extends CardContent

  /** What the net worth of the chosen accounts consists of now, in one currency (none: the reporting one): groups and the assets of each. */
  final case class Allocation(
      accounts: List[AccountId],
      folders: List[FolderId],
      groupBy: AllocationGrouping,
      currency: Option[AssetId],
      prices: Option[PriceScope]
  ) extends CardContent

  /**
   * Where the money of the filter's period came from and went, in one currency (none: the reporting one), `limit` rows of a kind; `filter` always has
   * a period.
   */
  final case class MoneyFlow(
      filter: LedgerFilterQuery,
      groupBy: CardGrouping,
      limit: Int,
      currency: Option[AssetId],
      ownPeriod: Option[Boolean]
  ) extends CardContent

  /**
   * `part` as a percentage of `whole` over one period, in one currency (none: the reporting one); the period is stored as in `NetWorthTrend`.
   * `withoutPartSubjects` leaves the expenses of the subjects of `part` out of `whole`, so that the same money is not in both.
   */
  final case class Ratio(
      part: RatioPart,
      whole: RatioWhole,
      withoutPartSubjects: Option[Boolean],
      goal: Option[RatioGoal],
      period: Option[String],
      from: Option[String],
      to: Option[String],
      currency: Option[AssetId],
      ownPeriod: Option[Boolean]
  ) extends CardContent

  /**
   * The placeholder of a stored card this version cannot read: `place` is its position, from 0, in the stored dashboard. Never stored itself.
   */
  final case class Unsupported(place: Int, storedType: Option[String]) extends CardContent

  /** The `type` of `Unsupported`; a stored card that has it is itself one this version cannot read. */
  val Placeholder: String = "Unsupported"

  given schema: Schema[CardContent] = DeriveSchema.gen[CardContent]

  private val cases: List[Schema.Case[CardContent, ?]] = schema match {
    case e: Schema.Enum[CardContent] => e.cases.toList
    case _                           => Nil
  }

  /** The types a card may have. */
  val types: List[String] = cases.map(_.id).filterNot(_ == Placeholder)

  def typeOf(content: CardContent): Option[String] = cases.find(_.isCase(content)).map(_.id)
}

final case class Card(title: Option[CardTitle], width: CardWidth, height: CardHeight, content: CardContent)

object Card {
  given Schema[Card] = DeriveSchema.gen[Card]
}

/** The part of a card every version can read, whatever its content is. */
final case class CardFrame(title: Option[CardTitle], width: CardWidth, height: CardHeight)

object CardFrame {
  given Schema[CardFrame] = DeriveSchema.gen[CardFrame]
}

/** A card as it is in the database; one whose content only another version can read keeps the whole stored JSON. */
enum StoredCard {
  case Readable(card: Card)
  case Unreadable(frame: CardFrame, storedType: Option[String], json: String)

  def framed(f: CardFrame): StoredCard = this match {
    case Readable(card)                  => Readable(card.copy(title = f.title, width = f.width, height = f.height))
    case Unreadable(_, storedType, json) => Unreadable(f, storedType, json)
  }
}

/** A card of a change: new content, or the content stored at `place` of the version being replaced. */
enum EditedCard {
  case Replaced(card: Card)
  case Kept(frame: CardFrame, place: Int)
}

/** A dashboard as stored: field names are the column names, so Quill maps it to `dashboards` without a schema. */
final case class Dashboard(id: DashboardId, walletId: WalletId, name: DashboardName, idx: Int, version: Int, cards: List[StoredCard])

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
  val MaxGoal: Int       = 1000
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

  /** The cards to store for a change of `dashboard`; the first place it does not have otherwise. */
  def edited(dashboard: Dashboard, cards: List[EditedCard]): Either[DashboardCardNotStored, List[StoredCard]] =
    cards.foldRight[Either[DashboardCardNotStored, List[StoredCard]]](Right(Nil)) { (card, rest) =>
      val stored = card match {
        case EditedCard.Replaced(c)        => Right(StoredCard.Readable(c))
        case EditedCard.Kept(frame, place) => dashboard.cards.lift(place).map(_.framed(frame)).toRight(DashboardCardNotStored(dashboard.id, place))
      }
      stored.flatMap(s => rest.map(s :: _))
    }

  private def numbered(ordered: List[Dashboard]): List[Dashboard] = ordered.zipWithIndex.map((d, i) => d.copy(idx = i))
}

/** A dashboard as the API shows it: a member never sees the wallet. */
final case class DashboardView(id: DashboardId, name: DashboardName, idx: Int, version: Int, cards: List[Card])

object DashboardView {

  /** A card that decodes but whose content this version does not `accept` is a placeholder too: it could not be sent back. */
  def of(d: Dashboard, accept: CardContent => Boolean): DashboardView = {
    def shown(card: StoredCard, place: Int): Card = card match {
      case StoredCard.Readable(c) if accept(c.content) => c
      case StoredCard.Readable(c)                      => c.copy(content = CardContent.Unsupported(place, CardContent.typeOf(c.content)))
      case StoredCard.Unreadable(f, storedType, _)     => Card(f.title, f.width, f.height, CardContent.Unsupported(place, storedType))
    }
    DashboardView(d.id, d.name, d.idx, d.version, d.cards.zipWithIndex.map(shown))
  }

  given Schema[DashboardView] = DeriveSchema.gen[DashboardView]
}

/** A create body that passed validation. */
final case class NewDashboard(name: DashboardName, cards: List[Card])

/** An update body that passed validation; it applies only to the dashboard at `version`. */
final case class DashboardEdit(version: Int, name: DashboardName, cards: List[EditedCard])
