package online.walletstate.dashboards.http

import online.walletstate.wallets.api.{AccountId, AssetId, FolderId}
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

/** What a card shows, as the client sends it. */
@discriminatorName("type")
sealed trait CardContentBody

object CardContentBody {
  @caseName("NetWorth") final case class NetWorthBody(
      @optionalField accounts: RequiredList[AccountId] = RequiredList.omitted,
      @optionalField folders: RequiredList[FolderId] = RequiredList.omitted,
      @optionalField currencies: RequiredList[AssetId] = RequiredList.omitted
  ) extends CardContentBody

  @caseName("Balances") final case class BalancesBody(
      @optionalField accounts: RequiredList[AccountId] = RequiredList.omitted,
      @optionalField folders: RequiredList[FolderId] = RequiredList.omitted,
      currency: Option[AssetId]
  ) extends CardContentBody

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
