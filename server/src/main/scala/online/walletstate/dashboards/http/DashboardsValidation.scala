package online.walletstate.dashboards.http

import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import online.walletstate.dashboards.domain.*
import online.walletstate.dashboards.http.CardContentBody.*
import online.walletstate.common.values.{TagKey, TagValue}
import online.walletstate.wallets.api.{
  AccountId,
  AssetId,
  FilterAmount,
  FolderId,
  LedgerFilter,
  LedgerFilterQuery,
  LedgerFilterValidation,
  LedgerPeriod,
  LedgerSearch,
  EntryKind,
  SubjectId
}
import zio.prelude.Validation

object DashboardsValidation {

  private def passThrough[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  /** The list was sent, even if empty. */
  private def present[In, A](name: String, get: In => RequiredList[A]): Validator[In, Unit] =
    Validator(
      List(FieldViolation(name, Rule.Required)),
      in => if (get(in).values.isDefined) Validation.unit else Validation.fail(FieldViolation(name, Rule.Required))
    )

  /** A list that must be sent, of distinct ids, at most `max`. */
  private def distinct[In, A](name: String, get: In => RequiredList[A], max: Int): Validator[In, List[A]] = {
    val items = (in: In) => get(in).values.getOrElse(Nil)
    Validator(
      present(name, get),
      Validator.field(name, items, Constraint.size[A](maxLength = max)),
      Validator.unique(name, items, identity[A])
    )((_, list, _) => list)
  }

  private val netWorth: Validator[NetWorthBody, CardContent] =
    Validator(
      distinct[NetWorthBody, AccountId]("accounts", _.accounts, Dashboard.MaxIds),
      distinct[NetWorthBody, FolderId]("folders", _.folders, Dashboard.MaxIds),
      distinct[NetWorthBody, AssetId]("currencies", _.currencies, Dashboard.MaxCurrencies)
    )(CardContent.NetWorth(_, _, _))

  private val balances: Validator[BalancesBody, CardContent] =
    Validator(
      distinct[BalancesBody, AccountId]("accounts", _.accounts, Dashboard.MaxIds),
      distinct[BalancesBody, FolderId]("folders", _.folders, Dashboard.MaxIds),
      passThrough[BalancesBody, Option[AssetId]](_.currency)
    )(CardContent.Balances(_, _, _))

  private val lists: List[(String, LedgerFilterBody => RequiredList[String])] =
    List(
      "kind"     -> (_.kind),
      "account"  -> (_.account),
      "category" -> (_.category),
      "asset"    -> (_.asset),
      "subject"  -> (_.subject),
      "folder"   -> (_.folder),
      "tag"      -> (_.tag)
    )

  private val listsSent: Validator[LedgerFilterBody, Unit] =
    Validator(
      lists.map((name, _) => FieldViolation(name, Rule.Required)),
      in =>
        Validation
          .validateAll(lists.collect { case (name, get) if get(in).values.isEmpty => Validation.fail(FieldViolation(name, Rule.Required)) })
          .unit
    )

  private val periodSent: Validator[LedgerFilterBody, Unit] =
    Validator(
      List(FieldViolation("period", Rule.Required)),
      in =>
        if (in.period.isDefined || in.from.isDefined || in.to.isDefined) Validation.unit
        else Validation.fail(FieldViolation("period", Rule.Required))
    )

  private def query(b: LedgerFilterBody): LedgerFilterQuery =
    LedgerFilterQuery(
      b.q,
      b.period,
      b.from,
      b.to,
      b.kind.values.getOrElse(Nil),
      b.account.values.getOrElse(Nil),
      b.category.values.getOrElse(Nil),
      b.asset.values.getOrElse(Nil),
      b.subject.values.getOrElse(Nil),
      b.folder.values.getOrElse(Nil),
      b.tag.values.getOrElse(Nil),
      b.amountMin,
      b.amountMax
    )

  /** The filter as it is stored: every value in its canonical text, once. */
  private def stored(f: LedgerFilter): LedgerFilterQuery = {
    val (preset, from, to) = f.period match {
      case Some(LedgerPeriod.Preset(p))   => (Some(p.code), None, None)
      case Some(LedgerPeriod.Dates(a, b)) => (None, a, b)
      case None                           => (None, None, None)
    }
    LedgerFilterQuery(
      f.search.map(LedgerSearch.value),
      preset,
      from.map(_.toString),
      to.map(_.toString),
      f.kinds.map(EntryKind.name),
      f.accounts.map(_.toLong.toString),
      f.categories.map(_.toLong.toString),
      f.assets.map(_.toLong.toString),
      f.subjects.map(_.toLong.toString),
      f.folders.map(_.toLong.toString),
      f.tags.map(t => TagKey.value(t.key) + t.value.fold("")(v => "=" + TagValue.value(v))),
      f.amount.flatMap(_.min).map(a => FilterAmount.value(a).bigDecimal.toPlainString),
      f.amount.flatMap(_.max).map(a => FilterAmount.value(a).bigDecimal.toPlainString)
    )
  }

  private val filter: Validator[LedgerFilterBody, LedgerFilterQuery] =
    Validator(listsSent, LedgerFilterValidation.filter.contramap(query))((_, f) => stored(f))

  private val filterWithPeriod: Validator[LedgerFilterBody, LedgerFilterQuery] =
    Validator(listsSent, periodSent, LedgerFilterValidation.filter.contramap(query))((_, _, f) => stored(f))

  private val incomeExpenses: Validator[IncomeExpensesBody, CardContent] =
    Validator(
      Validator.nested("filter", (b: IncomeExpensesBody) => b.filter, filterWithPeriod),
      passThrough[IncomeExpensesBody, Comparison](_.compare)
    )(CardContent.IncomeExpenses(_, _))

  private val topCategories: Validator[TopCategoriesBody, CardContent] =
    Validator(
      Validator.nested("filter", (b: TopCategoriesBody) => b.filter, filterWithPeriod),
      passThrough[TopCategoriesBody, CardSide](_.side),
      passThrough[TopCategoriesBody, CardGrouping](_.groupBy),
      Validator.field("limit", (b: TopCategoriesBody) => b.limit, Constraint.range(Dashboard.MinTop, Dashboard.MaxTop))
    )(CardContent.TopCategories(_, _, _, _))

  private val entries: Validator[EntriesBody, CardContent] =
    Validator(
      Validator.nested("filter", (b: EntriesBody) => b.filter, filter),
      Validator.field("limit", (b: EntriesBody) => b.limit, Constraint.range(Dashboard.MinRows, Dashboard.MaxRows))
    )(CardContent.Entries(_, _))

  private val upcomingPayments: Validator[UpcomingPaymentsBody, CardContent] =
    Validator(
      distinct[UpcomingPaymentsBody, SubjectId]("subjects", _.subjects, Dashboard.MaxIds),
      distinct[UpcomingPaymentsBody, FolderId]("folders", _.folders, Dashboard.MaxIds),
      Validator.field("days", (b: UpcomingPaymentsBody) => b.days, Dashboard.PaymentDays),
      Validator.field("limit", (b: UpcomingPaymentsBody) => b.limit, Constraint.range(Dashboard.MinRows, Dashboard.MaxRows))
    )(CardContent.UpcomingPayments(_, _, _, _))

  private val content: Validator[CardContentBody, CardContent] =
    Validator(
      List(netWorth, balances, incomeExpenses, topCategories, entries, upcomingPayments).flatMap(_.fields).distinct,
      {
        case b: NetWorthBody         => netWorth.run(b)
        case b: BalancesBody         => balances.run(b)
        case b: IncomeExpensesBody   => incomeExpenses.run(b)
        case b: TopCategoriesBody    => topCategories.run(b)
        case b: EntriesBody          => entries.run(b)
        case UnsortedBody()          => Validation.succeed(CardContent.Unsorted())
        case b: UpcomingPaymentsBody => upcomingPayments.run(b)
      }
    )

  private val card: Validator[CardBody, Card] =
    Validator(
      Validator.field("title", (b: CardBody) => b.title, Constraint.optional(CardTitle.constraint)),
      Validator.field("width", (b: CardBody) => b.width, CardWidth.constraint),
      Validator.field("height", (b: CardBody) => b.height, CardHeight.constraint),
      Validator.nested("content", (b: CardBody) => b.content, content)
    )(Card(_, _, _, _))

  private def cards[In](get: In => List[CardBody]): Validator[In, List[Card]] =
    Validator(
      Validator.field("cards", get, Constraint.size[CardBody](maxLength = Dashboard.MaxCards)),
      Validator.each("cards", get, card)
    )((_, items) => items)

  private def requiredCards[In](get: In => RequiredList[CardBody]): Validator[In, List[Card]] =
    Validator(present("cards", get), cards[In](in => get(in).values.getOrElse(Nil)))((_, items) => items)

  val create: Validator[CreateDashboardBody, NewDashboard] =
    Validator(
      Validator.field("name", (b: CreateDashboardBody) => b.name, DashboardName.constraint),
      cards[CreateDashboardBody](_.cards)
    )(NewDashboard(_, _))

  val update: Validator[UpdateDashboardBody, DashboardEdit] =
    Validator(
      passThrough[UpdateDashboardBody, Int](_.version),
      Validator.field("name", (b: UpdateDashboardBody) => b.name, DashboardName.constraint),
      requiredCards[UpdateDashboardBody](_.cards)
    )(DashboardEdit(_, _, _))

  val move: Validator[MoveDashboardBody, Int] =
    Validator(Validator.field("index", (b: MoveDashboardBody) => b.index, Constraint.range(0, Int.MaxValue)))(identity)
}
