package online.walletstate.marketdata

import online.walletstate.common.ids.Snowflake
import online.walletstate.marketdata.MarketDataFixtures.*
import online.walletstate.marketdata.api.PriceJobKey
import online.walletstate.marketdata.service.{DailyScheduler, ScheduleTarget}
import online.walletstate.testkit.{TestApp, TestPostgres, TestSql}
import zio.*
import zio.test.*

import java.time.{Instant, LocalDate}

object SchedulerSpec extends ZIOSpecDefault {

  private final case class Fake(ran: Set[PriceJobKey], started: Ref[List[(PriceJobKey, LocalDate, Instant)]]) extends ScheduleTarget {
    def startedSince(job: PriceJobKey, since: Instant, date: LocalDate): UIO[Boolean] = ZIO.succeed(ran.contains(job))

    def startScheduled(job: PriceJobKey, date: LocalDate): UIO[Unit] = Clock.instant.flatMap(now => started.update((job, date, now) :: _))

    def log: UIO[List[(PriceJobKey, LocalDate, Instant)]] = started.get.map(_.reverse)
  }

  /** A target whose first start dies, as a database outage would. */
  private final case class Dying(inner: Fake, dead: Ref[Boolean]) extends ScheduleTarget {
    def startedSince(job: PriceJobKey, since: Instant, date: LocalDate): UIO[Boolean] = inner.startedSince(job, since, date)

    def startScheduled(job: PriceJobKey, date: LocalDate): UIO[Unit] =
      dead.getAndSet(true).flatMap(done => if (done) inner.startScheduled(job, date) else ZIO.die(new RuntimeException("boom")))
  }

  private def fake(ran: Set[PriceJobKey] = Set.empty): UIO[Fake] = Ref.make(List.empty[(PriceJobKey, LocalDate, Instant)]).map(Fake(ran, _))

  // The scheduler runs in the background of the test clock: let it take what is due.
  private val settle: UIO[Unit] = Live.live(ZIO.sleep(50.millis))

  private def at(instant: String): UIO[Unit] = TestClock.setTime(Instant.parse(instant))

  private val Jobs = PriceJobKey.values.toList

  def spec =
    (suite("Schedule")(
      suite("The daily start")(
        test("every job starts for the date at 03:00 in Kyiv, every day") {
          for {
            target <- fake()
            _      <- at("2026-12-02T00:00:00Z")
            _      <- DailyScheduler(TestApp.marketDataConfig, target).run.fork
            _      <- settle
            early  <- target.log
            _      <- TestClock.adjust(59.minutes) *> settle
            before <- target.log
            _      <- TestClock.adjust(1.minute) *> settle
            first  <- target.log
            _      <- TestClock.adjust(24.hours) *> settle
            second <- target.log
          } yield assertTrue(
            early.isEmpty,
            before.isEmpty,
            first.map(r => (r._1, r._2.toString, r._3.toString)) == Jobs.map((_, "2026-12-02", "2026-12-02T01:00:00Z")),
            second.drop(4).map(r => (r._1, r._2.toString, r._3.toString)) == Jobs.map((_, "2026-12-03", "2026-12-03T01:00:00Z"))
          )
        },
        test("a start that dies does not end the loop: the other jobs and the next day still start") {
          for {
            inner  <- fake()
            dead   <- Ref.make(false)
            _      <- at("2026-12-02T00:00:00Z")
            _      <- DailyScheduler(TestApp.marketDataConfig, Dying(inner, dead)).run.fork
            _      <- settle
            _      <- TestClock.adjust(60.minutes) *> settle
            first  <- inner.log
            _      <- TestClock.adjust(24.hours) *> settle
            second <- inner.log
          } yield assertTrue(first.map(_._1) == Jobs.tail, second.drop(3).map(r => (r._1, r._2.toString)) == Jobs.map((_, "2026-12-03")))
        },
        test("the start follows the clock across the change to summer time") {
          for {
            target <- fake()
            _      <- at("2026-03-28T00:30:00Z")
            _      <- DailyScheduler(TestApp.marketDataConfig, target).run.fork
            _      <- settle
            _      <- TestClock.adjust(24.hours + 30.minutes) *> settle
            log    <- target.log
          } yield assertTrue(
            log.map(_._3.toString).distinct == List("2026-03-28T01:00:00Z", "2026-03-29T01:00:00Z"),
            log.map(_._2.toString).distinct == List("2026-03-28", "2026-03-29")
          )
        }
      ),
      suite("A start after the hour")(
        test("every job runs for today at once, and nothing is loaded for earlier days") {
          for {
            target <- fake()
            _      <- at("2026-12-02T07:00:00Z")
            _      <- DailyScheduler(TestApp.marketDataConfig, target).run.fork
            _      <- settle
            now    <- target.log
            _      <- TestClock.adjust(18.hours) *> settle
            later  <- target.log
          } yield assertTrue(
            now.map(r => (r._1, r._2.toString)) == Jobs.map((_, "2026-12-02")),
            later.drop(4).map(r => (r._1, r._2.toString)) == Jobs.map((_, "2026-12-03"))
          )
        },
        test("a job that already ran since the hour is not run again") {
          for {
            target <- fake(Set(PriceJobKey.Inzhur))
            _      <- at("2026-12-02T07:00:00Z")
            _      <- DailyScheduler(TestApp.marketDataConfig, target).run.fork
            _      <- settle
            now    <- target.log
          } yield assertTrue(now.map(_._1) == Jobs.filterNot(_ == PriceJobKey.Inzhur))
        },
        test("before the hour nothing starts at once") {
          for {
            target <- fake()
            _      <- at("2026-12-02T00:59:00Z")
            _      <- DailyScheduler(TestApp.marketDataConfig, target).run.fork
            _      <- settle
            now    <- target.log
          } yield assertTrue(now.isEmpty)
        }
      ),
      suite("With the real service")(
        test("a run that started after the hour for today counts, one for another day or before the hour does not") {
          for {
            s <- server()
            _ <- at("2026-12-02T07:00:00Z")
            _ <- TestSql.execute(
              """INSERT INTO job_runs (id, job, trigger, date_from, date_to, started_at, heartbeat_at, finished_at, status) VALUES
                |(1, 'Inzhur', 'Schedule', '2026-12-02', '2026-12-02', '2026-12-02T01:30:00Z', '2026-12-02T01:30:00Z', '2026-12-02T01:30:00Z', 'Succeeded'),
                |(2, 'CoinGecko', 'Schedule', '2026-12-02', '2026-12-02', '2026-12-02T00:30:00Z', '2026-12-02T00:30:00Z', '2026-12-02T00:30:00Z', 'Succeeded'),
                |(3, 'NbuRates', 'Manual', '2026-11-01', '2026-11-30', '2026-12-02T05:00:00Z', '2026-12-02T05:00:00Z', '2026-12-02T05:00:00Z', 'Succeeded')""".stripMargin
            )
            since = Instant.parse("2026-12-02T01:00:00Z")
            date  = LocalDate.parse("2026-12-02")
            inzhur <- s.marketData.jobs.startedSince(PriceJobKey.Inzhur, since, date)
            gecko  <- s.marketData.jobs.startedSince(PriceJobKey.CoinGecko, since, date)
            nbu    <- s.marketData.jobs.startedSince(PriceJobKey.NbuRates, since, date)
          } yield assertTrue(inzhur, !gecko, !nbu)
        },
        test("with the scheduler off nothing is started on its own") {
          for {
            s     <- server()
            _     <- at("2026-12-02T07:00:00Z")
            _     <- s.marketData.afterMigrations
            _     <- TestClock.adjust(48.hours) *> settle
            count <- TestSql.count("job_runs")
          } yield assertTrue(count == 0)
        },
        test("with the scheduler on every job starts after the server starts late") {
          for {
            s     <- server(TestApp.marketDataConfig.copy(schedulerEnabled = true))
            _     <- at("2026-12-02T07:00:00Z")
            _     <- s.marketData.afterMigrations
            count <- ZIO.withClock(Clock.ClockLive)(
              TestSql
                .strings("SELECT count(*) || ' ' || count(DISTINCT job) || ' ' || min(trigger) FROM job_runs")
                .repeatUntil(_ == List("4 4 Schedule"))
                .timeoutFail(new RuntimeException("the jobs did not start"))(10.seconds)
            )
          } yield assertTrue(count == List("4 4 Schedule"))
        }
      )
    ) @@ TestAspect.before(setNow) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
