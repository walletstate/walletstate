package online.walletstate.imports.domain

import online.walletstate.common.ids.WalletId
import online.walletstate.common.paging.{CursorKey, Page}
import zio.schema.annotation.discriminatorName
import zio.schema.{DeriveSchema, Schema}

import java.time.Instant

/** Why a delivery could not be processed: its payload was too large to keep, or the mapper could not read it. */
@discriminatorName("kind")
enum DeliveryProblem {
  case TooLarge
  case Unreadable(reason: String)
}

object DeliveryProblem {
  given Schema[DeliveryProblem] = DeriveSchema.gen[DeliveryProblem]
}

/** A payload as a source received it; `walletId` is internal and never leaves the server. `payload` is empty when it was `TooLarge`. */
final case class Delivery(
    walletId: WalletId,
    id: DeliveryId,
    sourceId: SourceId,
    receivedAt: Instant,
    payload: Option[String],
    problem: Option[DeliveryProblem]
)

object Delivery {
  val MaxPayloadBytes: Int = 1024 * 1024
}

final case class StatusCount(status: ItemStatus, count: Int)

object StatusCount {
  given Schema[StatusCount] = DeriveSchema.gen[StatusCount]
}

final case class DeliveryView(id: DeliveryId, receivedAt: Instant, problem: Option[DeliveryProblem], counts: List[StatusCount])

object DeliveryView {
  def of(d: Delivery, counts: List[StatusCount]): DeliveryView = DeliveryView(d.id, d.receivedAt, d.problem, counts)

  given Schema[DeliveryView]       = DeriveSchema.gen[DeliveryView]
  given Schema[Page[DeliveryView]] = Page.schema[DeliveryView]("DeliveryPage")
}

final case class PayloadView(payload: Option[String])

object PayloadView {
  given Schema[PayloadView] = DeriveSchema.gen[PayloadView]
}

/** A delivery's place in the list, newest first. */
final case class DeliveryKey(receivedAt: Instant, id: DeliveryId)

object DeliveryKey {
  given CursorKey[DeliveryKey] = new CursorKey[DeliveryKey] {
    def encode(key: DeliveryKey): String = s"${key.receivedAt}|${key.id.toLong}"

    def decode(raw: String): Option[DeliveryKey] =
      raw.split('|') match {
        case Array(at, id) =>
          for { t <- scala.util.Try(Instant.parse(at)).toOption; i <- DeliveryId.parse(id).toOption } yield DeliveryKey(t, i)
        case _ => None
      }
  }
}
