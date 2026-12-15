package online.walletstate.common.ids

import zio.*
import zio.config.*
import zio.config.magnolia.deriveConfig

import java.util.concurrent.TimeUnit

trait IdGenerator {
  def nextLong: UIO[Long]

  final def next[T](using id: IdCompanion[T]): UIO[T] = nextLong.map(id.fromLong)
}

final case class SnowflakeConfig(node: Long)

object SnowflakeConfig {
  val config: Config[SnowflakeConfig] = deriveConfig[SnowflakeConfig].mapKey(toKebabCase).nested("snowflake")
}

// 1 sign bit | 42 bits ms since Epoch (~139 years) | 10 bits node | 11 bits sequence
object Snowflake {
  val Epoch: Long       = 1767225600000L // 2026-01-01T00:00:00Z
  val NodeBits: Int     = 10
  val SequenceBits: Int = 11
  val MaxNode: Long     = (1L << NodeBits) - 1
  val MaxSequence: Long = (1L << SequenceBits) - 1

  final case class State(lastMs: Long, sequence: Long)

  val initial: State = State(-1L, 0L)

  // Monotonic even if the clock goes back; borrows the next millisecond on sequence overflow.
  def step(state: State, nowMs: Long): State = {
    val ms = math.max(nowMs, state.lastMs)
    if (ms > state.lastMs) State(ms, 0L)
    else if (state.sequence < MaxSequence) State(ms, state.sequence + 1)
    else State(ms + 1, 0L)
  }

  def compose(state: State, node: Long): Long = ((state.lastMs - Epoch) << (NodeBits + SequenceBits)) | (node << SequenceBits) | state.sequence

  def timestampOf(id: Long): Long = (id >> (NodeBits + SequenceBits)) + Epoch

  final case class Live(node: Long, state: Ref[State]) extends IdGenerator {
    def nextLong: UIO[Long] =
      for {
        now <- Clock.currentTime(TimeUnit.MILLISECONDS)
        s   <- state.updateAndGet(step(_, now))
      } yield compose(s, node)
  }

  def make(node: Long): IO[Config.Error, IdGenerator] =
    if (node < 0 || node > MaxNode)
      ZIO.fail(Config.Error.InvalidData(Chunk("snowflake", "node"), s"must be in 0..$MaxNode, got $node"))
    else Ref.make(initial).map(Live(node, _))

  val layer: ZLayer[Any, Config.Error, IdGenerator] =
    ZLayer(ZIO.config(SnowflakeConfig.config).flatMap(c => make(c.node)))
}
