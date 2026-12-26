package online.walletstate.dashboards.db

import online.walletstate.dashboards.domain.{Card, CardContent, CardFrame, StoredCard}
import zio.json.*
import zio.json.ast.Json
import zio.json.JsonCodec as ZJsonCodec
import zio.schema.Schema
import zio.schema.codec.JsonCodec

/** Reads stored cards one by one, so a card written by a newer version does not make the others unreadable. */
object StoredCardCodec {
  private val cards: ZJsonCodec[Card]       = JsonCodec.jsonCodec(Schema[Card])
  private val frames: ZJsonCodec[CardFrame] = JsonCodec.jsonCodec(Schema[CardFrame])

  private val card: ZJsonCodec[StoredCard] = ZJsonCodec(JsonEncoder[Json].contramap(encode), JsonDecoder[Json].mapOrFail(decode))

  given ZJsonCodec[List[StoredCard]] = ZJsonCodec(JsonEncoder.list(using card.encoder), JsonDecoder.list(using card.decoder))

  private def decode(json: Json): Either[String, StoredCard] = {
    val text       = json.toJson
    val storedType = field(json, "content").flatMap(field(_, "type")).collect { case Json.Str(name) => name }
    frames.decodeJson(text).map { frame =>
      cards.decodeJson(text) match {
        case Right(card) if !storedType.contains(CardContent.Placeholder) => StoredCard.Readable(card)
        case _                                                            => StoredCard.Unreadable(frame, storedType, text)
      }
    }
  }

  private def encode(card: StoredCard): Json = card match {
    case StoredCard.Readable(c)                => ast(cards.encodeJson(c, None).toString)
    case StoredCard.Unreadable(frame, _, json) =>
      (ast(json), ast(frames.encodeJson(frame, None).toString)) match {
        case (Json.Obj(stored), Json.Obj(current)) =>
          val names = current.map(_._1).toSet
          Json.Obj(current ++ stored.filterNot((name, _) => names.contains(name)))
        case (other, _) => other
      }
  }

  private def field(json: Json, name: String): Option[Json] = json match {
    case o: Json.Obj => o.get(name)
    case _           => None
  }

  private def ast(text: String): Json = text.fromJson[Json].fold(e => throw new IllegalStateException(s"Invalid stored card: $e"), identity)
}
