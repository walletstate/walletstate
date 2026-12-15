package online.walletstate.wallets

import online.walletstate.common.context.{TokenType, WalletContext}
import online.walletstate.common.ids.{Snowflake, UserId, WalletId}
import online.walletstate.common.values.{Tags, Zone}
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import online.walletstate.wallets.api.*
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

import java.time.Instant

object LedgerPortsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def quoted(xs: List[String]): String = xs.map(x => s"\"$x\"").mkString("[", ",", "]")

  private def ctx(wallet: String) =
    ZLayer.succeed(
      WalletContext(UserId.fromLong(1L), WalletId.parse(wallet).toOption.get, TokenType.Cookie, Instant.EPOCH, Instant.EPOCH)
    )

  private def account(s: String): AccountId = AccountId.parse(s).toOption.get
  private def asset(s: String): AssetId     = AssetId.parse(s).toOption.get

  private def draft(postings: (String, String, String)*): EntryDraft =
    EntryDraft(
      Instant.parse("2026-03-10T10:00:00Z"),
      None,
      EntryKind.Other,
      Tags.empty,
      postings.toList.map((a, s, n) => PostingDraft(account(a), asset(s), Amount.unchecked(BigDecimal(n))))
    )

  private def posting(a: String, s: String, n: String) = s"""{"account":"$a","asset":"$s","amount":"$n","tags":[]}"""

  private def entry(c: TestApp.Caller, postings: (String, String, String)*) =
    c.post(
      "/api/entries",
      s"""{"datetime":"2026-03-10T10:00:00Z","tags":[],"postings":[${postings.map(posting.tupled).mkString(",")}]}"""
    )

  private final case class World(
      wallet: String,
      uah: String,
      eur: String,
      gbp: String,
      mono: String,
      cash: String,
      groceries: String,
      unsorted: String
  )

  private def world(c: TestApp.Caller): Task[World] = {
    def newAsset(t: String) = c.post("/api/assets", s"""{"type":"Fiat","ticker":"$t","name":"$t","identifiers":[]}""").map(id)
    def newAccount(tpe: String, name: String, assets: List[String]) =
      c.post("/api/accounts", s"""{"type":"$tpe","name":"$name","supportedAssets":${quoted(assets)},"tags":[]}""").map(id)
    for {
      w    <- c.createWallet("Гаманець")
      uah  <- newAsset("UAH")
      eur  <- newAsset("EUR")
      gbp  <- newAsset("GBP")
      mono <- newAccount("Asset", "Mono Black", List(uah))
      cash <- newAccount("Asset", "Готівка", Nil)
      groc <- newAccount("Expense", "Продукти", Nil)
      all  <- c.get("/api/accounts")
      sys = all.json match {
        case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o }.flatMap(o =>
            o.get("role").zip(o.get("id")).map { case (Json.Str(r), Json.Str(i)) => r -> i; case _ => "" -> "" }
          )
        case _ => Nil
      }
    } yield World(id(w), uah, eur, gbp, mono, cash, groc, sys.toMap.getOrElse("Unsorted", ""))
  }

  def spec =
    (suite("Wallet ports for other modules")(
      test("LedgerRefs lists the wallet's accounts, not another wallet's, and the system accounts") {
        for {
          routes    <- TestApp.routes()
          a         <- TestApp.caller(routes)
          _         <- a.register("alice")
          wa        <- world(a)
          b         <- TestApp.caller(routes)
          _         <- b.register("bob")
          wb        <- world(b)
          (refs, _) <- TestApp.ledger
          found     <- refs.accounts(Set(account(wa.mono), account(wb.mono), account(wa.unsorted))).provideLayer(ctx(wa.wallet))
          unsorted  <- refs.systemAccount(AccountRole.Unsorted).provideLayer(ctx(wa.wallet))
        } yield assertTrue(
          found.map(_.id).toSet == Set(account(wa.mono), account(wa.unsorted)),
          found.find(_.id == account(wa.mono)).exists(r => r.supportedAssets == List(asset(wa.uah)) && r.isActive && !r.isSystem),
          found.find(_.id == account(wa.unsorted)).exists(_.role.contains(AccountRole.Unsorted)),
          unsorted == account(wa.unsorted)
        )
      },
      test("LedgerRefs reports retired accounts, enabled assets only and the wallet's zone") {
        for {
          routes    <- TestApp.routes()
          c         <- TestApp.caller(routes)
          _         <- c.register("alice")
          w         <- world(c)
          _         <- c.post(s"/api/wallet-assets/${w.gbp}/disable")
          _         <- c.post(s"/api/accounts/${w.cash}/retire")
          (refs, _) <- TestApp.ledger
          retired   <- refs.accounts(Set(account(w.cash))).provideLayer(ctx(w.wallet))
          enabled   <- refs.enabledAssets(Set(asset(w.uah), asset(w.gbp), asset("999999"))).provideLayer(ctx(w.wallet))
          zone      <- refs.zone.provideLayer(ctx(w.wallet))
        } yield assertTrue(retired.map(_.isActive) == List(false), enabled == Set(asset(w.uah)), zone == Zone.from("Europe/Kyiv").get)
      },
      test("check reports each problem and agrees with entry creation on the same postings") {
        for {
          routes      <- TestApp.routes()
          c           <- TestApp.caller(routes)
          _           <- c.register("alice")
          w           <- world(c)
          _           <- c.post(s"/api/wallet-assets/${w.gbp}/disable")
          retiredCash <- c.post(s"/api/accounts/${w.cash}/retire")
          (_, drafts) <- TestApp.ledger
          cases = List(
            "ok"          -> List((w.mono, w.uah, "-1"), (w.groceries, w.uah, "1")),
            "unknown"     -> List((w.mono, w.uah, "-1"), ("12345", w.uah, "1")),
            "not enabled" -> List((w.groceries, w.gbp, "-1"), (w.cash, w.gbp, "1")),
            "unsupported" -> List((w.mono, w.eur, "-1"), (w.groceries, w.eur, "1")),
            "retired"     -> List((w.cash, w.uah, "-1"), (w.groceries, w.uah, "1")),
            "unbalanced"  -> List((w.mono, w.uah, "-2"), (w.groceries, w.uah, "1"))
          )
          checked <- drafts.check(cases.map((_, ps) => draft(ps*))).provideLayer(ctx(w.wallet))
          created <- ZIO.foreach(cases)((_, ps) => entry(c, ps*))
        } yield assertTrue(
          retiredCash.status == Status.Ok,
          checked(0) == Nil,
          checked(1) == List(DraftProblem.AccountMissing(account("12345"))),
          checked(2).contains(DraftProblem.AssetNotEnabled(asset(w.gbp))),
          checked(3) == List(DraftProblem.AssetNotSupported(account(w.mono), asset(w.eur))),
          checked(4) == List(DraftProblem.AccountRetired(account(w.cash))),
          checked(5) == List(DraftProblem.Unbalanced(List(Imbalance(asset(w.uah), Amount.unchecked(BigDecimal("-1")))))),
          created.map(_.status == Status.Created) == checked.map(_.isEmpty),
          created.map(_.str("error")) == List(
            None,
            Some("EntryAccountNotFound"),
            Some("EntryAssetNotEnabled"),
            Some("EntryAssetNotSupported"),
            Some("EntryAccountRetired"),
            Some("EntryUnbalanced")
          )
        )
      },
      test("create writes a draft as an entry authored by the context's user") {
        for {
          routes      <- TestApp.routes()
          c           <- TestApp.caller(routes)
          _           <- c.register("alice")
          w           <- world(c)
          (_, drafts) <- TestApp.ledger
          created     <- drafts.create(draft((w.mono, w.uah, "-5"), (w.groceries, w.uah, "5"))).provideLayer(ctx(w.wallet))
          read        <- c.get(s"/api/entries/${created.toLong}")
          author      <- TestSql.strings(s"SELECT updated_by FROM entries WHERE id = ${created.toLong}")
        } yield assertTrue(
          read.status == Status.Ok,
          read.body.contains("-5"),
          author == List("1")
        )
      },
      test("create refuses what check refuses, with the same problems, and writes nothing") {
        for {
          routes      <- TestApp.routes()
          c           <- TestApp.caller(routes)
          _           <- c.register("alice")
          w           <- world(c)
          _           <- c.post(s"/api/accounts/${w.cash}/retire")
          (_, drafts) <- TestApp.ledger
          bad = List(
            draft((w.cash, w.uah, "-1"), (w.groceries, w.uah, "1")),
            draft((w.mono, w.eur, "-1"), (w.groceries, w.eur, "1")),
            draft((w.mono, w.uah, "-2"), (w.groceries, w.uah, "1")),
            draft((w.mono, w.uah, "-1"), ("12345", w.uah, "1"))
          )
          checked <- drafts.check(bad).provideLayer(ctx(w.wallet))
          refused <- ZIO.foreach(bad)(d => drafts.create(d).provideLayer(ctx(w.wallet)).flip)
          count   <- TestSql.count("entries")
        } yield assertTrue(refused.map(_.toList) == checked, count == 0)
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
