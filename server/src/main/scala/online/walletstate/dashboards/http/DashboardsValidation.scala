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
  PriceScope,
  SeriesStep,
  SubjectId
}
import zio.prelude.Validation
import zio.schema.Schema
import zio.schema.codec.JsonCodec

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

  private val priceScope: Constraint[Option[String], Option[PriceScope]] = Constraint.optional(PriceScope.constraint)

  private val netWorth: Validator[NetWorthBody, CardContent] =
    Validator(
      distinct[NetWorthBody, AccountId]("accounts", _.accounts, Dashboard.MaxIds),
      distinct[NetWorthBody, FolderId]("folders", _.folders, Dashboard.MaxIds),
      distinct[NetWorthBody, AssetId]("currencies", _.currencies, Dashboard.MaxCurrencies),
      Validator.field("prices", (b: NetWorthBody) => b.prices, priceScope)
    )(CardContent.NetWorth(_, _, _, _))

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
      passThrough[IncomeExpensesBody, Comparison](_.compare),
      passThrough[IncomeExpensesBody, Option[AssetId]](_.currency),
      passThrough[IncomeExpensesBody, Option[Boolean]](_.ownPeriod)
    )(CardContent.IncomeExpenses(_, _, _, _))

  private val topLimit: Validator[TopCategoriesBody, Int] = {
    def upTo(max: Int) = Validator.field("limit", (b: TopCategoriesBody) => b.limit, Constraint.range(Dashboard.MinTop, max))
    val bars           = upTo(Dashboard.MaxTop)
    val pie            = upTo(Dashboard.MaxSlices)
    Validator((bars.fields ++ pie.fields).distinct, b => if (b.view.contains(TopView.Pie)) pie.run(b) else bars.run(b))
  }

  /** Two levels are drawn only as rings. */
  private val topGrouping: Validator[TopCategoriesBody, CardGrouping] = {
    val inList = FieldViolation("groupBy", Rule.OneOf(List(CardGrouping.Categories, CardGrouping.Folders).map(_.toString)))
    Validator(
      List(inList),
      b =>
        if (b.groupBy == CardGrouping.FoldersAndCategories && !b.view.contains(TopView.Pie)) Validation.fail(inList)
        else Validation.succeed(b.groupBy)
    )
  }

  private val topCategories: Validator[TopCategoriesBody, CardContent] =
    Validator(
      Validator.nested("filter", (b: TopCategoriesBody) => b.filter, filterWithPeriod),
      Validator(passThrough[TopCategoriesBody, CardSide](_.side), topGrouping)((_, _)),
      topLimit,
      Validator(
        passThrough[TopCategoriesBody, Option[AssetId]](_.currency),
        passThrough[TopCategoriesBody, Option[TopView]](_.view),
        passThrough[TopCategoriesBody, Option[Boolean]](_.ownPeriod)
      )((_, _, _))
    ) { case (filter, (side, groupBy), limit, (currency, view, ownPeriod)) =>
      CardContent.TopCategories(filter, side, groupBy, limit, currency, view, ownPeriod)
    }

  private val flowGrouping: Validator[MoneyFlowBody, CardGrouping] = {
    val oneLevel = FieldViolation("groupBy", Rule.OneOf(List(CardGrouping.Folders, CardGrouping.Categories).map(_.toString)))
    Validator(
      List(oneLevel),
      b => if (b.groupBy == CardGrouping.FoldersAndCategories) Validation.fail(oneLevel) else Validation.succeed(b.groupBy)
    )
  }

  private val moneyFlow: Validator[MoneyFlowBody, CardContent] =
    Validator(
      Validator.nested("filter", (b: MoneyFlowBody) => b.filter, filterWithPeriod),
      flowGrouping,
      Validator.field("limit", (b: MoneyFlowBody) => b.limit, Constraint.range(Dashboard.MinTop, Dashboard.MaxTop)),
      Validator(
        passThrough[MoneyFlowBody, Option[AssetId]](_.currency),
        passThrough[MoneyFlowBody, Option[Boolean]](_.ownPeriod)
      )((_, _))
    ) { case (filter, groupBy, limit, (currency, ownPeriod)) => CardContent.MoneyFlow(filter, groupBy, limit, currency, ownPeriod) }

  private val step: Constraint[String, SeriesStep] = SeriesStep.constraint

  private val incomeExpensesTrend: Validator[IncomeExpensesTrendBody, CardContent] =
    Validator(
      Validator.nested("filter", (b: IncomeExpensesTrendBody) => b.filter, filterWithPeriod),
      passThrough[IncomeExpensesTrendBody, TrendShow](_.show),
      Validator.field("step", (b: IncomeExpensesTrendBody) => b.step, Constraint.optional(step)),
      Validator(
        passThrough[IncomeExpensesTrendBody, Option[AssetId]](_.currency),
        passThrough[IncomeExpensesTrendBody, Option[Boolean]](_.ownPeriod)
      )((_, _))
    ) { case (filter, show, chosen, (currency, ownPeriod)) => CardContent.IncomeExpensesTrend(filter, show, chosen, currency, ownPeriod) }

  private def ofPeriod(period: Option[String], from: Option[String], to: Option[String]): LedgerFilterQuery =
    LedgerFilterQuery(None, period, from, to, Nil, Nil, Nil, Nil, Nil, Nil, Nil, None, None)

  /** The period of a card that has it outside a filter; one is required. */
  private def cardPeriod[In](get: In => LedgerFilterQuery): Validator[In, LedgerFilterQuery] = {
    val sent: Validator[LedgerFilterQuery, Unit] =
      Validator(
        List(FieldViolation("period", Rule.Required)),
        q =>
          if (q.period.isDefined || q.from.isDefined || q.to.isDefined) Validation.unit
          else Validation.fail(FieldViolation("period", Rule.Required))
      )
    Validator(sent, LedgerFilterValidation.filter)((_, f) => stored(f)).contramap(get)
  }

  private val netWorthTrend: Validator[NetWorthTrendBody, CardContent] =
    Validator(
      Validator(
        distinct[NetWorthTrendBody, AccountId]("accounts", _.accounts, Dashboard.MaxIds),
        distinct[NetWorthTrendBody, FolderId]("folders", _.folders, Dashboard.MaxIds)
      )((_, _)),
      cardPeriod[NetWorthTrendBody](b => ofPeriod(b.period, b.from, b.to)),
      Validator.field("step", (b: NetWorthTrendBody) => b.step, Constraint.optional(step)),
      Validator(
        passThrough[NetWorthTrendBody, Option[AssetId]](_.currency),
        Validator.field("prices", (b: NetWorthTrendBody) => b.prices, priceScope),
        passThrough[NetWorthTrendBody, Option[Boolean]](_.ownPeriod)
      )((_, _, _))
    ) { case ((accounts, folders), period, chosen, (currency, prices, ownPeriod)) =>
      CardContent.NetWorthTrend(accounts, folders, period.period, period.from, period.to, chosen, currency, prices, ownPeriod)
    }

  private val allocation: Validator[AllocationBody, CardContent] =
    Validator(
      distinct[AllocationBody, AccountId]("accounts", _.accounts, Dashboard.MaxIds),
      distinct[AllocationBody, FolderId]("folders", _.folders, Dashboard.MaxIds),
      Validator(passThrough[AllocationBody, AllocationGrouping](_.groupBy), passThrough[AllocationBody, Option[AssetId]](_.currency))((_, _)),
      Validator.field("prices", (b: AllocationBody) => b.prices, priceScope)
    ) { case (accounts, folders, (groupBy, currency), prices) => CardContent.Allocation(accounts, folders, groupBy, currency, prices) }

  /** The filter of a sum whose period is that of the card. */
  private val filterWithoutPeriod: Validator[LedgerFilterBody, LedgerFilterQuery] =
    filter
      .contramap[LedgerFilterBody](_.copy(period = None, from = None, to = None))
      .ensure[LedgerFilterBody]("period", Rule.Conflicts("period"))(_.period.isEmpty)
      .ensure[LedgerFilterBody]("from", Rule.Conflicts("period"))(_.from.isEmpty)
      .ensure[LedgerFilterBody]("to", Rule.Conflicts("period"))(_.to.isEmpty)

  private val sumName: Constraint[Option[String], Option[SumName]] = Constraint.optional(SumName.constraint)

  private val ratioPart: Validator[RatioPartBody, RatioPart] =
    Validator(
      passThrough[RatioPartBody, RatioShow](_.show),
      Validator.nested("filter", (b: RatioPartBody) => b.filter, filterWithoutPeriod),
      Validator.field("name", (b: RatioPartBody) => b.name, sumName)
    )(RatioPart(_, _, _))

  private val ratioWhole: Validator[RatioWholeBody, RatioWhole] =
    Validator(
      passThrough[RatioWholeBody, CardSide](_.show),
      Validator.nested("filter", (b: RatioWholeBody) => b.filter, filterWithoutPeriod),
      Validator.field("name", (b: RatioWholeBody) => b.name, sumName)
    )(RatioWhole(_, _, _))

  private val ratioGoal: Validator[RatioGoal, RatioGoal] =
    Validator(
      passThrough[RatioGoal, GoalKind](_.kind),
      Validator.field("percent", (g: RatioGoal) => g.percent, Constraint.range(1, Dashboard.MaxGoal))
    )(RatioGoal(_, _))

  private val ratio: Validator[RatioBody, CardContent] =
    Validator(
      Validator(
        Validator.nested("part", (b: RatioBody) => b.part, ratioPart),
        Validator.nested("whole", (b: RatioBody) => b.whole, ratioWhole)
      )((_, _)),
      Validator.nestedOption("goal", (b: RatioBody) => b.goal, ratioGoal),
      cardPeriod[RatioBody](b => ofPeriod(b.period, b.from, b.to)),
      Validator(
        passThrough[RatioBody, Option[Boolean]](_.withoutPartSubjects),
        passThrough[RatioBody, Option[AssetId]](_.currency),
        passThrough[RatioBody, Option[Boolean]](_.ownPeriod)
      )((_, _, _))
    ) { case ((part, whole), goal, period, (withoutPartSubjects, currency, ownPeriod)) =>
      CardContent.Ratio(part, whole, withoutPartSubjects, goal, period.period, period.from, period.to, currency, ownPeriod)
    }

  private val entries: Validator[EntriesBody, CardContent] =
    Validator(
      Validator.nested("filter", (b: EntriesBody) => b.filter, filter),
      Validator.field("limit", (b: EntriesBody) => b.limit, Constraint.range(Dashboard.MinRows, Dashboard.MaxRows)),
      passThrough[EntriesBody, Option[Boolean]](_.ownPeriod)
    )(CardContent.Entries(_, _, _))

  private val upcomingPayments: Validator[UpcomingPaymentsBody, CardContent] =
    Validator(
      distinct[UpcomingPaymentsBody, SubjectId]("subjects", _.subjects, Dashboard.MaxIds),
      distinct[UpcomingPaymentsBody, FolderId]("folders", _.folders, Dashboard.MaxIds),
      Validator.field("days", (b: UpcomingPaymentsBody) => b.days, Dashboard.PaymentDays),
      Validator.field("limit", (b: UpcomingPaymentsBody) => b.limit, Constraint.range(Dashboard.MinRows, Dashboard.MaxRows))
    )(CardContent.UpcomingPayments(_, _, _, _))

  /** `Unsupported` has nothing to stand for unless a stored card is kept. */
  private val placeholder: FieldViolation = FieldViolation("type", Rule.OneOf(CardContent.types))

  private val content: Validator[CardContentBody, CardContent] =
    Validator(
      placeholder :: List(
        netWorth,
        balances,
        incomeExpenses,
        topCategories,
        entries,
        upcomingPayments,
        netWorthTrend,
        incomeExpensesTrend,
        allocation,
        moneyFlow,
        ratio
      ).flatMap(_.fields).distinct,
      {
        case b: NetWorthBody            => netWorth.run(b)
        case b: BalancesBody            => balances.run(b)
        case b: IncomeExpensesBody      => incomeExpenses.run(b)
        case b: TopCategoriesBody       => topCategories.run(b)
        case b: EntriesBody             => entries.run(b)
        case UnsortedBody()             => Validation.succeed(CardContent.Unsorted())
        case b: UpcomingPaymentsBody    => upcomingPayments.run(b)
        case b: NetWorthTrendBody       => netWorthTrend.run(b)
        case b: IncomeExpensesTrendBody => incomeExpensesTrend.run(b)
        case b: AllocationBody          => allocation.run(b)
        case b: MoneyFlowBody           => moneyFlow.run(b)
        case b: RatioBody               => ratio.run(b)
        case _: UnsupportedBody         => Validation.fail(placeholder)
      }
    )

  private val storedContent = JsonCodec.jsonCodec(Schema[CardContent])
  private val sentContent   = JsonCodec.jsonCodec(Schema[CardContentBody])

  /** Whether a stored content could be sent back as it is: a newer version may allow a period or a limit this one refuses. */
  def accepts(stored: CardContent): Boolean =
    sentContent.decodeJson(storedContent.encodeJson(stored, None)).exists(content.run(_).toEither.isRight)

  private val frame: Validator[CardBody, CardFrame] =
    Validator(
      Validator.field("title", (b: CardBody) => b.title, Constraint.optional(CardTitle.constraint)),
      Validator.field("width", (b: CardBody) => b.width, CardWidth.constraint),
      Validator.field("height", (b: CardBody) => b.height, CardHeight.constraint)
    )(CardFrame(_, _, _))

  private val card: Validator[CardBody, Card] =
    Validator(frame, Validator.nested("content", (b: CardBody) => b.content, content))((f, c) => Card(f.title, f.width, f.height, c))

  private val editedCard: Validator[CardBody, EditedCard] =
    Validator(
      card.fields.filterNot(_.field == "content.type"),
      b =>
        b.content match {
          case UnsupportedBody(place, _) => frame.run(b).map(EditedCard.Kept(_, place))
          case _                         => card.run(b).map(EditedCard.Replaced(_))
        }
    )

  private def cards[In, A](get: In => List[CardBody], card: Validator[CardBody, A]): Validator[In, List[A]] =
    Validator(
      Validator.field("cards", get, Constraint.size[CardBody](maxLength = Dashboard.MaxCards)),
      Validator.each("cards", get, card)
    )((_, items) => items)

  /** Each stored card is kept at most once. */
  private def distinctPlaces[In](get: In => List[CardBody]): Validator[In, Unit] =
    Validator.unique(
      "cards",
      (in: In) => get(in).zipWithIndex,
      {
        case (CardBody(_, _, _, UnsupportedBody(place, _)), _) => Left(place)
        case (_, i)                                            => Right(i)
      },
      ".content.place"
    )

  private def editedCards[In](get: In => RequiredList[CardBody]): Validator[In, List[EditedCard]] = {
    val sent = (in: In) => get(in).values.getOrElse(Nil)
    Validator(present("cards", get), cards(sent, editedCard), distinctPlaces(sent))((_, items, _) => items)
  }

  val create: Validator[CreateDashboardBody, NewDashboard] =
    Validator(
      Validator.field("name", (b: CreateDashboardBody) => b.name, DashboardName.constraint),
      cards[CreateDashboardBody, Card](_.cards, card)
    )(NewDashboard(_, _))

  val update: Validator[UpdateDashboardBody, DashboardEdit] =
    Validator(
      passThrough[UpdateDashboardBody, Int](_.version),
      Validator.field("name", (b: UpdateDashboardBody) => b.name, DashboardName.constraint),
      editedCards[UpdateDashboardBody](_.cards)
    )(DashboardEdit(_, _, _))

  val move: Validator[MoveDashboardBody, Int] =
    Validator(Validator.field("index", (b: MoveDashboardBody) => b.index, Constraint.range(0, Int.MaxValue)))(identity)
}
