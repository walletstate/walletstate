package online.walletstate.marketdata.sources

import zio.*

/** Spaces the requests to one source: a request starts at least the interval after the previous one started. */
trait Throttle {
  def run[R, E, A](request: ZIO[R, E, A]): ZIO[R, E, A]
}

object Throttle {
  val none: Throttle = new Throttle {
    def run[R, E, A](request: ZIO[R, E, A]): ZIO[R, E, A] = request
  }

  def make(interval: Duration): UIO[Throttle] =
    for {
      gate <- Semaphore.make(1)
      last <- Ref.make(Option.empty[Long])
    } yield new Throttle {
      private val spacing = interval.toNanos

      private val waitTurn: UIO[Unit] =
        gate.withPermit(
          for {
            now     <- Clock.nanoTime
            started <- last.get
            wait = started.fold(0L)(s => math.max(0L, s + spacing - now))
            _  <- ZIO.sleep(Duration.fromNanos(wait)).when(wait > 0)
            at <- Clock.nanoTime
            _  <- last.set(Some(at))
          } yield ()
        )

      def run[R, E, A](request: ZIO[R, E, A]): ZIO[R, E, A] = waitTurn *> request
    }
}
