package online.walletstate.dashboards.http

import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import online.walletstate.dashboards.domain.*
import online.walletstate.dashboards.http.CardContentBody.*
import online.walletstate.wallets.api.{AccountId, AssetId, FolderId}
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

  private val content: Validator[CardContentBody, CardContent] =
    Validator(
      (netWorth.fields ++ balances.fields).distinct,
      {
        case b: NetWorthBody => netWorth.run(b)
        case b: BalancesBody => balances.run(b)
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
