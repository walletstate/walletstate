package online.walletstate.dashboards

import online.walletstate.common.ids.WalletId
import online.walletstate.dashboards.domain.*
import online.walletstate.dashboards.http.*
import online.walletstate.dashboards.http.CardContentBody.*
import online.walletstate.wallets.api.{AccountId, AssetId, FolderId}
import zio.json.*
import zio.schema.Schema
import zio.schema.codec.JsonCodec
import zio.test.*

object DashboardDomainSpec extends ZIOSpecDefault {

  private def account(n: Long): AccountId = AccountId.fromLong(n)
  private def folder(n: Long): FolderId   = FolderId.fromLong(n)
  private def asset(n: Long): AssetId     = AssetId.fromLong(n)

  private def netWorth(currencies: List[AssetId] = Nil): CardContentBody =
    NetWorthBody(RequiredList.of(Nil), RequiredList.of(Nil), RequiredList.of(currencies))

  private def card(width: Int = 4, content: CardContentBody = netWorth(), title: Option[String] = None, height: Int = 2) =
    CardBody(title, width, height, content)

  private def violations(body: CreateDashboardBody): List[String] =
    DashboardsValidation.create.run(body).toEither.left.toOption.toList.flatMap(_.toList).map(_.field)

  private def dashboard(n: Long, idx: Int): Dashboard =
    Dashboard(DashboardId.fromLong(n), WalletId.fromLong(1L), DashboardName.from(s"D$n").get, idx, 1, Nil)

  def spec = suite("Dashboard domain")(
    suite("validation")(
      test("Invalid fields are reported together") {
        val body = CreateDashboardBody(" ", List(card(), card(), card(width = 5)))
        assertTrue(violations(body) == List("name", "cards[2].width"))
      },
      test("Too many currencies") {
        val body = CreateDashboardBody("Огляд", List(card(content = netWorth(List(1L, 2L, 3L, 4L).map(asset)))))
        assertTrue(violations(body) == List("cards[0].content.currencies"))
      },
      test("every violation of a card is named under its path") {
        val tooMany = (1L to 51L).toList
        val body    = CreateDashboardBody(
          "x" * 65,
          List(
            card(
              title = Some(" "),
              height = 7,
              content = BalancesBody(RequiredList.of(tooMany.map(account)), RequiredList.of(List(folder(1), folder(1))), None)
            ),
            card(content = netWorth(List(asset(1), asset(1))))
          )
        )
        assertTrue(
          violations(body) == List(
            "name",
            "cards[0].title",
            "cards[0].height",
            "cards[0].content.accounts",
            "cards[0].content.folders[1]",
            "cards[1].content.currencies[1]"
          )
        )
      },
      test("at most 40 cards, widths 3, 4, 6, 8 and 12, heights 1 to 6") {
        val many = CreateDashboardBody("Огляд", List.fill(41)(card()))
        val ok   = CreateDashboardBody("Огляд", List(3, 4, 6, 8, 12).map(card(_)) ++ (1 to 6).map(h => card(height = h)))
        assertTrue(violations(many) == List("cards"), violations(ok).isEmpty)
      },
      test("a valid body becomes a dashboard in the given order and the name and title are trimmed") {
        val body   = CreateDashboardBody("  Огляд ", List(card(title = Some(" Банки ")), card(width = 12)))
        val result = DashboardsValidation.create.run(body).toEither
        assertTrue(
          result.map(_.name.value) == Right("Огляд"),
          result.map(_.cards.map(c => c.title.map(_.value))) == Right(List(Some("Банки"), None)),
          result.map(_.cards.map(c => c.width.value)) == Right(List(4, 12))
        )
      }
    ),
    suite("JSON")(
      test("every card type survives a round trip") {
        val cards = List(
          Card(
            None,
            CardWidth.from(4).get,
            CardHeight.from(2).get,
            CardContent.NetWorth(List(account(1)), List(folder(2)), List(asset(3), asset(4)))
          ),
          Card(
            CardTitle.from("Баланси"),
            CardWidth.from(12).get,
            CardHeight.from(6).get,
            CardContent.Balances(Nil, List(folder(5)), Some(asset(6)))
          ),
          Card(None, CardWidth.from(3).get, CardHeight.from(1).get, CardContent.Balances(List(account(7)), Nil, None))
        )
        val codec = JsonCodec.jsonCodec(Schema[List[Card]])
        assertTrue(codec.decodeJson(codec.encodeJson(cards, None).toString) == Right(cards))
      },
      test("the stored form is pinned: literal stored JSON (absent title and currency are stored as null) decodes and encodes to itself") {
        val codec  = JsonCodec.jsonCodec(Schema[List[Card]])
        val stored = List(
          """[{"title":"Чиста вартість","width":4,"height":2,"content":{"type":"NetWorth","accounts":["1"],"folders":["2"],"currencies":["3","4"]}}]""",
          """[{"title":"Баланси","width":12,"height":6,"content":{"type":"Balances","accounts":[],"folders":["5"],"currency":"6"}}]""",
          """[{"title":null,"width":3,"height":1,"content":{"type":"NetWorth","accounts":[],"folders":[],"currencies":[]}}]""",
          """[{"title":null,"width":6,"height":3,"content":{"type":"Balances","accounts":["7"],"folders":[],"currency":null}}]"""
        )
        val roundTrips = stored.map(json => codec.decodeJson(json).map(cards => codec.encodeJson(cards, None).toString))
        assertTrue(roundTrips == stored.map(Right(_)))
      },
      test("a stored card without a list reads it as empty, and without a currency as none") {
        val codec = JsonCodec.jsonCodec(Schema[List[Card]])
        val cards = codec.decodeJson(
          """[{"width":4,"height":2,"content":{"type":"NetWorth","currencies":["3"]}},{"width":4,"height":2,"content":{"type":"Balances"}}]"""
        )
        assertTrue(
          cards.map(_.map(_.content)) == Right(
            List(CardContent.NetWorth(Nil, Nil, List(asset(3))), CardContent.Balances(Nil, Nil, None))
          )
        )
      },
      test("the type tells the content apart") {
        val codec = JsonCodec.jsonCodec(Schema[CardContentBody])
        assertTrue(
          codec.decodeJson("""{"type":"NetWorth","accounts":[],"folders":[],"currencies":["5"]}""") ==
            Right(NetWorthBody(RequiredList.of(Nil), RequiredList.of(Nil), RequiredList.of(List(asset(5))))),
          codec.decodeJson("""{"type":"Balances","accounts":["1"],"folders":[]}""") ==
            Right(BalancesBody(RequiredList.of(List(account(1))), RequiredList.of(Nil), None))
        )
      },
      test("Unknown type") {
        val codec = JsonCodec.jsonCodec(Schema[CardContentBody])
        assertTrue(codec.decodeJson("""{"type":"Chart","accounts":[],"folders":[]}""").isLeft, codec.decodeJson("""{"accounts":[]}""").isLeft)
      }
    ),
    suite("order")(
      test("moving renumbers from 0 and an index past the end places last") {
        val all                             = List(dashboard(1, 0), dashboard(2, 1), dashboard(3, 2))
        def ids(r: Option[List[Dashboard]]) = r.map(_.map(d => d.id.toLong -> d.idx))
        assertTrue(
          ids(Dashboard.moved(all, DashboardId.fromLong(3), 0)) == Some(List(3L -> 0, 1L -> 1, 2L -> 2)),
          ids(Dashboard.moved(all, DashboardId.fromLong(1), 99)) == Some(List(2L -> 0, 3L -> 1, 1L -> 2)),
          ids(Dashboard.moved(all, DashboardId.fromLong(2), 1)) == Some(List(1L -> 0, 2L -> 1, 3L -> 2)),
          Dashboard.moved(all, DashboardId.fromLong(9), 0).isEmpty
        )
      },
      test("removing renumbers without gaps") {
        val all = List(dashboard(1, 0), dashboard(2, 1), dashboard(3, 2))
        assertTrue(Dashboard.removed(all, DashboardId.fromLong(1)).map(d => d.id.toLong -> d.idx) == List(2L -> 0, 3L -> 1))
      }
    )
  )
}
