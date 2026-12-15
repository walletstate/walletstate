package online.walletstate.marketdata.service

import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.marketdata.api.*
import online.walletstate.marketdata.db.MarketDataQueries
import online.walletstate.marketdata.domain.JobRun
import online.walletstate.wallets.api.{MarketPrices, PriceAssetNotGlobal, PriceData, PriceSameAsset}
import zio.*

/** Executes one recorded run: reads the job's list and the catalogue, lets the job load, writes the prices and records how it ended. */
final case class JobRunner(
    quill: WalletStateQuill,
    prices: MarketPrices,
    catalogue: GlobalCatalogue,
    jobs: Map[PriceJobKey, PriceJobImpl]
) extends MarketDataQueries {

  // Started uninterruptible, so that the run is ended as interrupted even if the server stops before the work begins. The heartbeat is forked in
  // the uninterruptible acquire step and would inherit that: it is made interruptible, or ending the run waits for it.
  def execute(run: JobRun): UIO[Unit] =
    Ref.make(0).flatMap { written =>
      ZIO
        .acquireReleaseWith(heartbeat(run).interruptible.fork)(_.interrupt)(_ => work(run, written))
        .interruptible
        .onInterrupt(interrupted(run, written))
        .catchAllCause { cause =>
          if (cause.isInterruptedOnly) ZIO.refailCause(cause)
          else
            ZIO.logErrorCause(s"Price job ${run.job} failed", cause) *>
              (WalletStateClock.now <*> written.get).flatMap((at, count) =>
                quill.global(endRun(run.finished(at, count, List(RunProblem(None, None, "unexpected error"))))).ignore
              )
        }
    }

  // A stopped server (the module's scope closing) ends its runs as failed, while it still can.
  private def interrupted(run: JobRun, written: Ref[Int]): UIO[Unit] = (WalletStateClock.now <*> written.get).flatMap((at, count) =>
    quill.global(endRun(run.copy(pricesWritten = count).interrupted(at))).ignore
  )

  private def work(run: JobRun, written: Ref[Int]): UIO[Unit] =
    for {
      mapping <- quill.global(jobAssetsOf(run.job)).orDie
      all     <- catalogue.read
      outcome <- jobs(run.job).load(LoadRequest(run.range.days, mapping, all))
      refused <- save(outcome.prices.distinct, written)
      count   <- written.get
      at      <- WalletStateClock.now
      _       <- quill.global(endRun(run.finished(at, count, outcome.problems ++ refused))).orDie
    } yield ()

  private def heartbeat(run: JobRun): UIO[Nothing] =
    (ZIO.sleep(JobRunner.HeartbeatEvery) *> WalletStateClock.now.flatMap(at => quill.global(beat(run.id, at)).ignore)).forever

  // A price whose asset was retired meanwhile is dropped with its problem; the rest are written.
  private def save(all: List[PriceData], written: Ref[Int]): UIO[List[RunProblem]] =
    ZIO.foldLeft(all.grouped(JobRunner.ChunkSize).toList)(List.empty[RunProblem])((problems, chunk) =>
      saveChunk(chunk, written).map(problems ++ _)
    )

  private def saveChunk(chunk: List[PriceData], written: Ref[Int]): UIO[List[RunProblem]] =
    prices.upsert(chunk).foldZIO(
      {
        case PriceAssetNotGlobal(asset) =>
          saveChunk(chunk.filterNot(p => p.base == asset || p.quote == asset), written)
            .map(RunProblem(Some(asset), None, "not an active global asset") :: _)
        case PriceSameAsset(asset) =>
          saveChunk(chunk.filterNot(_.base == asset), written).map(RunProblem(Some(asset), None, "a price of an asset in itself") :: _)
      },
      saved => written.update(_ + saved.size).as(Nil)
    )
}

object JobRunner {
  val HeartbeatEvery: Duration = 30.seconds
  val ChunkSize: Int           = 500
}
