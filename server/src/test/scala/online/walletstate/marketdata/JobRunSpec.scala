package online.walletstate.marketdata

import online.walletstate.marketdata.api.*
import online.walletstate.marketdata.domain.JobRun
import zio.test.*

import java.time.{Instant, LocalDate}

object JobRunSpec extends ZIOSpecDefault {

  private val at = Instant.parse("2026-12-02T10:00:00Z")

  private val running =
    JobRun(
      PriceRunId.fromLong(1),
      PriceJobKey.NbuRates,
      RunTrigger.Manual,
      None,
      LocalDate.parse("2026-12-02"),
      LocalDate.parse("2026-12-02"),
      at,
      at,
      None,
      RunStatus.Running,
      0,
      Nil,
      0
    )

  private def problems(n: Int) = List.tabulate(n)(i => RunProblem(None, None, s"problem $i"))

  def spec = suite("How a run ends")(
    test("a run without problems succeeded, even when it wrote nothing") {
      assertTrue(running.finished(at, 3, Nil).status == RunStatus.Succeeded, running.finished(at, 0, Nil).status == RunStatus.Succeeded)
    },
    test("a run with problems that wrote prices is partly failed") {
      assertTrue(running.finished(at, 1, problems(1)).status == RunStatus.PartlyFailed)
    },
    test("a run with problems that wrote nothing failed") {
      assertTrue(running.finished(at, 0, problems(1)).status == RunStatus.Failed)
    },
    test("the first 100 problems are kept and the others are counted") {
      val done = running.finished(at, 1, problems(250))
      assertTrue(
        done.problems == problems(100),
        done.problemsMore == 150,
        done.problemCount == 250,
        done.view.problems.size == 100,
        done.summary.problemCount == 250
      )
    },
    test("an interrupted run failed with that problem, whatever it had written") {
      val done = running.copy(pricesWritten = 5).interrupted(at)
      assertTrue(
        done.status == RunStatus.Failed,
        done.problems.map(_.message) == List("interrupted"),
        done.finishedAt.contains(at),
        done.pricesWritten == 5
      )
    }
  )
}
