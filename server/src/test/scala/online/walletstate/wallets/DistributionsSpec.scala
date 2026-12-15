package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object DistributionsSpec extends ZIOSpecDefault {

  private def id(r: TestResponse): String = r.str("id").getOrElse(throw new IllegalStateException(r.body))

  private def violated(r: TestResponse): List[String] =
    r.at("details", "fields").toList.flatMap {
      case Json.Arr(xs) => xs.toList.collect { case o: Json.Obj => o.get("field").collect { case Json.Str(f) => f }.getOrElse("") }
      case _            => Nil
    }.sorted

  private def member(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      w <- c.createWallet(s"Гаманець $username")
    } yield (c, id(w))

  private def admin(routes: Routes[Any, Response], username: String) =
    for {
      c <- TestApp.caller(routes)
      _ <- c.register(username)
      _ <- TestSql.execute(s"UPDATE users SET role = 'Admin' WHERE username = '$username'")
    } yield c

  private def assetBody(tpe: String, ticker: String, scale: Option[Int] = None, isActive: Option[Boolean] = None): String =
    s"""{"type":"$tpe","ticker":"$ticker","name":"$ticker","identifiers":[]${scale.fold("")(s => s""","scale":$s""")}${isActive.fold("")(a =>
        s""","isActive":$a"""
      )}}"""

  private def custom(c: TestApp.Caller, tpe: String, ticker: String, scale: Option[Int] = None) =
    c.post("/api/assets", assetBody(tpe, ticker, scale)).map(id)

  private def global(a: TestApp.Caller, tpe: String, ticker: String, scale: Option[Int] = None) =
    a.post("/api/admin/assets", assetBody(tpe, ticker, scale)).map(id)

  private def pay(asset: String, payDate: String, amount: String, record: Option[String] = None) =
    s"""{${record.fold("")(r => s""""recordDate":"$r",""")}"payDate":"$payDate","amount":"$amount","asset":"$asset"}"""

  private def body(frequency: String, payments: List[String]): String = s"""{"frequency":"$frequency","payments":[${payments.mkString(",")}]}"""

  private def fixture = TestApp.routes()

  private def insertDistributions(asset: String, tpe: String, wallet: String): String =
    s"INSERT INTO distributions (asset_id, asset_type, wallet_id, frequency, updated_at) VALUES ($asset, '$tpe', $wallet, 'Monthly', now())"

  private def insertPayment(asset: String, wallet: String, paid: String, scope: String, date: String = "2026-01-01"): String =
    s"INSERT INTO distribution_payments (asset_id, wallet_id, pay_date, amount, payment_asset_id, payment_asset_scope) VALUES ($asset, $wallet, '$date', 1, $paid, '$scope')"

  private val Parent  = "distributions_asset_id_owner_id_asset_type_fkey"
  private val Payment = "distribution_payments_asset_id_owner_id_fkey"
  // Postgres cuts a generated constraint name at 63 bytes.
  private val Paid = "distribution_payments_payment_asset_id_payment_asset_owner_fkey"

  def spec =
    (suite("Distributions")(
      test("an administrator announces a global fund's distribution, every wallet reads it, members cannot change it") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          (w, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          uah    <- global(a, "Fiat", "UAH")
          fund   <- global(a, "Fund", "INZHUR")
          set    <- a.put(
            s"/api/admin/assets/$fund/distributions",
            body("Monthly", List(pay(uah, "2026-07-20", "1.15"), pay(uah, "2026-06-20", "1.10", Some("2026-05-31"))))
          )
          adm  <- a.get(s"/api/admin/assets/$fund/distributions")
          byW  <- w.get(s"/api/assets/$fund/distributions")
          byX  <- x.get(s"/api/assets/$fund/distributions")
          put  <- w.put(s"/api/assets/$fund/distributions", body("Monthly", Nil))
          del  <- w.delete(s"/api/assets/$fund/distributions")
          gone <- a.delete(s"/api/admin/assets/$fund/distributions")
          none <- w.get(s"/api/assets/$fund/distributions")
          rows <- TestSql.count("distributions")
          pays <- TestSql.count("distribution_payments")
        } yield assertTrue(
          set.status == Status.Ok,
          set.str("asset").contains(fund),
          set.str("frequency").contains("Monthly"),
          set.at("payments").exists(
            _.toString ==
              s"""[{"recordDate":"2026-05-31","payDate":"2026-06-20","amount":"1.10","asset":"$uah"},{"recordDate":null,"payDate":"2026-07-20","amount":"1.15","asset":"$uah"}]"""
          ),
          adm.body == set.body,
          byW.body == set.body,
          byX.body == set.body,
          put.status == Status.NotFound,
          put.str("error").contains("AssetNotFound"),
          del.status == Status.NotFound,
          del.str("error").contains("AssetNotFound"),
          gone.status == Status.NoContent,
          none.status == Status.NotFound,
          none.str("error").contains("DistributionsNotFound"),
          rows == 0,
          pays == 0
        )
      },
      test("a member manages a custom stock's distributions; another wallet and the admin route cannot see them") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          usd    <- custom(w, "Fiat", "USD")
          stock  <- custom(w, "Stock", "AAPL")
          before <- w.get(s"/api/assets/$stock/distributions")
          set    <- w.put(s"/api/assets/$stock/distributions", body("Quarterly", List(pay(usd, "2026-08-14", "0.25"))))
          again  <- w.put(s"/api/assets/$stock/distributions", body("Irregular", Nil))
          read   <- w.get(s"/api/assets/$stock/distributions")
          other  <- x.get(s"/api/assets/$stock/distributions")
          theirs <- x.put(s"/api/assets/$stock/distributions", body("Monthly", Nil))
          viaAdm <- admin(routes, "root").flatMap(_.get(s"/api/admin/assets/$stock/distributions"))
          del    <- w.delete(s"/api/assets/$stock/distributions")
          twice  <- w.delete(s"/api/assets/$stock/distributions")
          rows   <- TestSql.count("distributions")
          pays   <- TestSql.count("distribution_payments")
        } yield assertTrue(
          before.str("error").contains("DistributionsNotFound"),
          set.status == Status.Ok,
          again.status == Status.Ok,
          read.str("frequency").contains("Irregular"),
          read.at("payments").contains(Json.Arr()),
          other.str("error").contains("AssetNotFound"),
          theirs.str("error").contains("AssetNotFound"),
          viaAdm.str("error").contains("AssetNotFound"),
          del.status == Status.NoContent,
          twice.str("error").contains("DistributionsNotFound"),
          rows == 0,
          pays == 0
        )
      },
      test("distributions only go on funds and stocks") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          (w, _) <- member(routes, "alice")
          uah    <- custom(w, "Fiat", "UAH")
          bond   <- custom(w, "Bond", "UZ")
          fund   <- custom(w, "Fund", "ULIS")
          asBond <- w.put(s"/api/assets/$bond/distributions", body("Monthly", Nil))
          asFiat <- w.put(s"/api/assets/$uah/distributions", body("Monthly", Nil))
          gBond  <- global(a, "Bond", "UA1").flatMap(b => a.put(s"/api/admin/assets/$b/distributions", body("Monthly", Nil)))
          ok     <- w.put(s"/api/assets/$fund/distributions", body("Monthly", Nil))
          rows   <- TestSql.count("distributions")
        } yield assertTrue(
          List(asBond, asFiat, gBond).forall(r => r.status == Status.Conflict && r.str("error").contains("DistributionsAssetInvalid")),
          ok.status == Status.Ok,
          rows == 1
        )
      },
      test("a payment asset is an active asset that is not a bond, fund or stock, global for a global fund") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, _)  <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          uah     <- global(a, "Fiat", "UAH")
          gfund   <- global(a, "Fund", "INZHUR")
          gstock  <- global(a, "Stock", "AAPL")
          mine    <- custom(w, "Fiat", "MYC")
          theirs  <- custom(x, "Fiat", "THEIRS")
          fund    <- custom(w, "Fund", "ULIS")
          other   <- custom(w, "Fund", "ULIS2")
          retire  <- custom(w, "Fiat", "OLD")
          viaMine <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(mine, "2026-07-20", "1"))))
          viaFund <-
            a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"), pay(gstock, "2026-08-20", "1"))))
          unknown     <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay("12345", "2026-07-20", "1"))))
          globalOk    <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          customOk    <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(mine, "2026-07-20", "1"))))
          foreign     <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(theirs, "2026-07-20", "1"))))
          asFund      <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(other, "2026-07-20", "1"))))
          _           <- w.put(s"/api/assets/$other/distributions", body("Monthly", List(pay(retire, "2026-07-20", "1"))))
          _           <- w.put(s"/api/assets/$retire", assetBody("Fiat", "OLD", isActive = Some(false)))
          retiredNew  <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(retire, "2026-07-20", "1"))))
          retiredKept <- w.put(s"/api/assets/$other/distributions", body("Monthly", List(pay(retire, "2026-07-20", "2"))))
        } yield assertTrue(
          List(viaMine, viaFund, unknown, foreign, asFund, retiredNew).forall(r =>
            r.status == Status.Conflict && r.str("error").contains("DistributionPaymentAssetInvalid")
          ),
          viaFund.at("details", "field").contains(Json.Str("payments[1].asset")),
          unknown.at("details", "field").contains(Json.Str("payments[0].asset")),
          globalOk.status == Status.Ok,
          customOk.status == Status.Ok,
          retiredKept.status == Status.Ok
        )
      },
      test("a payment asset with a scale above eight accepts amounts up to that scale") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          eth    <- custom(w, "Crypto", "ETH", scale = Some(18))
          fund   <- custom(w, "Fund", "ULIS")
          ok     <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(eth, "2026-07-20", "0.123456789012"))))
          back   <- w.get(s"/api/assets/$fund/distributions")
          tkn    <- custom(w, "Crypto", "TKN", scale = Some(10))
          bad    <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(tkn, "2026-07-20", "0.12345678901"))))
        } yield assertTrue(
          ok.status == Status.Ok,
          back.at("payments").exists(_.toString.contains(""""amount":"0.123456789012"""")),
          bad.status == Status.Conflict,
          bad.at("details", "field").contains(Json.Str("payments[0].amount"))
        )
      },
      test("a per-unit amount allows eight decimal places, finer is refused naming the index in the request") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          (w, _) <- member(routes, "alice")
          uah    <- global(a, "Fiat", "UAH")
          gfund  <- global(a, "Fund", "INZHUR")
          yen    <- custom(w, "Fiat", "JPY", scale = Some(0))
          fund   <- custom(w, "Fund", "ULIS")
          small  <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "0.0835"))))
          back   <- a.get(s"/api/admin/assets/$gfund/distributions")
          admin_ <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "0.083500001"))))
          order  <- w.put(
            s"/api/assets/$fund/distributions",
            body("Monthly", List(pay(yen, "2026-08-20", "83.123456789"), pay(yen, "2026-07-20", "83")))
          )
          fine   <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(yen, "2026-08-20", "83"), pay(yen, "2026-07-20", "83.0"))))
          sorted <- w.get(s"/api/assets/$fund/distributions")
        } yield assertTrue(
          small.status == Status.Ok,
          back.at("payments").exists(_.toString.contains(""""amount":"0.0835"""")),
          admin_.status == Status.Conflict,
          admin_.str("error").contains("DistributionsAmountsInvalid"),
          admin_.at("details", "field").contains(Json.Str("payments[0].amount")),
          order.at("details", "field").contains(Json.Str("payments[0].amount")),
          fine.status == Status.Ok,
          sorted.at("payments").exists(_.toString.contains(""""payDate":"2026-07-20"""")),
          sorted.at("payments").exists(p => p.toString.indexOf("2026-07-20") < p.toString.indexOf("2026-08-20"))
        )
      },
      test("invalid fields are reported together and nothing is stored") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          uah    <- custom(w, "Fiat", "UAH")
          fund   <- custom(w, "Fund", "ULIS")
          r      <- w.put(
            s"/api/assets/$fund/distributions",
            body(
              "Monthly",
              List(pay(uah, "2026-06-20", "1.10"), pay(uah, "2026-06-20", "1.10"), pay(uah, "2026-05-20", "1.10", Some("2026-06-25")))
            )
          )
          freq <- w.put(s"/api/assets/$fund/distributions", body("Weekly", List(pay(uah, "2026-06-20", "0"))))
          bad  <- w.put(s"/api/assets/$fund/distributions", """{"payments":[]}""")
          rows <- TestSql.count("distributions")
        } yield assertTrue(
          r.status == Status.BadRequest,
          r.str("error").contains("ValidationFailed"),
          violated(r) == List("payments[1].payDate", "payments[2].recordDate"),
          violated(freq) == List("frequency", "payments[0].amount"),
          bad.status == Status.BadRequest,
          rows == 0
        )
      },
      test("an unknown asset is not found and the admin routes need the admin role") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          (w, _) <- member(routes, "alice")
          uah    <- custom(w, "Fiat", "UAH")
          get    <- w.get("/api/assets/12345/distributions")
          put    <- w.put("/api/assets/12345/distributions", body("Monthly", Nil))
          adm    <- a.get("/api/admin/assets/12345/distributions")
          non    <- w.get(s"/api/admin/assets/$uah/distributions")
        } yield assertTrue(
          get.str("error").contains("AssetNotFound"),
          put.str("error").contains("AssetNotFound"),
          adm.str("error").contains("AssetNotFound"),
          non.status == Status.Forbidden,
          non.str("error").contains("AdminRequired")
        )
      },
      test("a fund keeps its type while it has distributions, and a payment asset cannot become a bond, fund or stock") {
        for {
          routes   <- fixture
          (w, _)   <- member(routes, "alice")
          uah      <- custom(w, "Fiat", "UAH")
          fund     <- custom(w, "Fund", "ULIS")
          free     <- custom(w, "Fund", "FREE")
          _        <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          toStock  <- w.put(s"/api/assets/$fund", assetBody("Stock", "ULIS", isActive = Some(true)))
          renamed  <- w.put(s"/api/assets/$fund", assetBody("Fund", "ULIS2", isActive = Some(true)))
          payBond  <- w.put(s"/api/assets/$uah", assetBody("Bond", "UAH", isActive = Some(true)))
          payFund  <- w.put(s"/api/assets/$uah", assetBody("Fund", "UAH", isActive = Some(true)))
          payStock <- w.put(s"/api/assets/$uah", assetBody("Stock", "UAH", isActive = Some(true)))
          payOther <- w.put(s"/api/assets/$uah", assetBody("Crypto", "UAH", isActive = Some(true)))
          freeStk  <- w.put(s"/api/assets/$free", assetBody("Stock", "FREE", isActive = Some(true)))
          _        <- w.delete(s"/api/assets/$fund/distributions")
          freed    <- w.put(s"/api/assets/$fund", assetBody("Stock", "ULIS", isActive = Some(true)))
        } yield assertTrue(
          List(toStock, payBond, payFund, payStock).forall(r =>
            r.status == Status.Conflict && r.str("error").contains("AssetTypeLocked")
          ),
          renamed.status == Status.Ok,
          payOther.status == Status.Ok,
          freeStk.status == Status.Ok,
          freed.status == Status.Ok
        )
      },
      test("the database refuses distributions on a type or an owner other than the asset's, for custom and global assets") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, ww) <- member(routes, "alice")
          (_, xw) <- member(routes, "bob")
          uah     <- global(a, "Fiat", "UAH")
          gfund   <- global(a, "Fund", "INZHUR")
          gstock  <- global(a, "Stock", "AAPL")
          fund    <- custom(w, "Fund", "ULIS")
          stock   <- custom(w, "Stock", "MSFT")
          bond    <- custom(w, "Bond", "UZ")
          fiat    <- custom(w, "Fiat", "USD")
          own    = Map("app.wallet_id" -> ww)
          theirs = Map("app.wallet_id" -> xw)
          fundFine   <- TestSql.refusal(own)(insertDistributions(fund, "Fund", ww))
          stockFine  <- TestSql.refusal(own)(insertDistributions(stock, "Stock", ww))
          notPaying  <- TestSql.refusal(own)(insertDistributions(bond, "Fund", ww))
          fiatAsFund <- TestSql.refusal(own)(insertDistributions(fiat, "Fund", ww))
          fiatType   <- TestSql.refusal(own)(insertDistributions(fiat, "Fiat", ww))
          bondType   <- TestSql.refusal(own)(insertDistributions(bond, "Bond", ww))
          wrongType  <- TestSql.refusal(own)(insertDistributions(stock, "Fund", ww))
          another    <- TestSql.refusal(theirs)(insertDistributions(fund, "Fund", xw))
          asGlobal   <- TestSql.refusal(Map.empty)(insertDistributions(fund, "Fund", "NULL"))
          globalFine <- TestSql.refusal(Map.empty)(insertDistributions(gfund, "Fund", "NULL"))
          globalStk  <- TestSql.refusal(Map.empty)(insertDistributions(gstock, "Stock", "NULL"))
          globalType <- TestSql.refusal(Map.empty)(insertDistributions(gstock, "Fund", "NULL"))
          notPaysGlb <- TestSql.refusal(Map.empty)(insertDistributions(uah, "Fund", "NULL"))
          asCustom   <- TestSql.refusal(own)(insertDistributions(gfund, "Fund", ww))
          _          <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          _          <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(fiat, "2026-07-20", "1"))))
          walletPay  <- TestSql.refusal(own)(insertPayment(gfund, ww, uah, "Global"))
          globalPay  <- TestSql.refusal(Map.empty)(insertPayment(gfund, "NULL", uah, "Global"))
          ownPay     <- TestSql.refusal(own)(insertPayment(fund, ww, fiat, "Wallet"))
          foreignPay <- TestSql.refusal(theirs)(insertPayment(fund, xw, uah, "Global"))
          asGlobPay  <- TestSql.refusal(Map.empty)(insertPayment(fund, "NULL", uah, "Global"))
        } yield assertTrue(
          fundFine.isEmpty,
          stockFine.isEmpty,
          notPaying.contains(TestSql.foreignKey(Parent)),
          fiatAsFund.contains(TestSql.foreignKey(Parent)),
          fiatType.map(_.state).contains("23514"),
          bondType.map(_.state).contains("23514"),
          wrongType.contains(TestSql.foreignKey(Parent)),
          another.contains(TestSql.foreignKey(Parent)),
          asGlobal.contains(TestSql.foreignKey(Parent)),
          globalFine.isEmpty,
          globalStk.isEmpty,
          globalType.contains(TestSql.foreignKey(Parent)),
          notPaysGlb.contains(TestSql.foreignKey(Parent)),
          asCustom.contains(TestSql.foreignKey(Parent)),
          walletPay.contains(TestSql.foreignKey(Payment)),
          globalPay.isEmpty,
          ownPay.isEmpty,
          foreignPay.contains(TestSql.foreignKey(Payment)),
          asGlobPay.contains(TestSql.foreignKey(Payment))
        )
      },
      test("the database refuses a payment asset of another owner, for custom and global assets") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, ww) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          uah     <- global(a, "Fiat", "UAH")
          gfund   <- global(a, "Fund", "INZHUR")
          fund    <- custom(w, "Fund", "ULIS")
          usd     <- custom(w, "Fiat", "USD")
          theirs  <- custom(x, "Fiat", "USD")
          _       <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          _       <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          own = Map("app.wallet_id" -> ww)
          customOwn    <- TestSql.refusal(own)(insertPayment(fund, ww, usd, "Wallet"))
          customGlobal <- TestSql.refusal(own)(insertPayment(fund, ww, uah, "Global"))
          alienWallet  <- TestSql.refusal(own)(insertPayment(fund, ww, theirs, "Wallet"))
          alienGlobal  <- TestSql.refusal(own)(insertPayment(fund, ww, theirs, "Global"))
          swapped      <- TestSql.refusal(own)(insertPayment(fund, ww, uah, "Wallet"))
          globalOwn    <- TestSql.refusal(Map.empty)(insertPayment(gfund, "NULL", uah, "Global"))
          globalCustom <- TestSql.refusal(Map.empty)(insertPayment(gfund, "NULL", usd, "Wallet"))
          globalAsOwn  <- TestSql.refusal(Map.empty)(insertPayment(gfund, "NULL", usd, "Global"))
          globalSwap   <- TestSql.refusal(Map.empty)(insertPayment(gfund, "NULL", uah, "Wallet"))
        } yield assertTrue(
          customOwn.isEmpty,
          customGlobal.isEmpty,
          alienWallet.contains(TestSql.foreignKey(Paid)),
          alienGlobal.contains(TestSql.foreignKey(Paid)),
          swapped.contains(TestSql.foreignKey(Paid)),
          globalOwn.isEmpty,
          globalCustom.map(_.state).contains(TestSql.NotNullViolation),
          globalAsOwn.contains(TestSql.foreignKey(Paid)),
          globalSwap.map(_.state).contains(TestSql.NotNullViolation)
        )
      },
      test("the database refuses changing the type of an asset that has distributions") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, ww) <- member(routes, "alice")
          uah     <- global(a, "Fiat", "UAH")
          gfund   <- global(a, "Fund", "INZHUR")
          gfree   <- global(a, "Fund", "INZHUR2")
          fund    <- custom(w, "Fund", "ULIS")
          free    <- custom(w, "Fund", "ULIS2")
          _       <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          _       <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          own    = Map("app.wallet_id" -> ww)
          retype = (asset: String, tpe: String) => s"UPDATE assets SET type = '$tpe' WHERE id = $asset"
          toStock     <- TestSql.refusal(own)(retype(fund, "Stock"))
          toFiat      <- TestSql.refusal(own)(retype(fund, "Fiat"))
          globalStock <- TestSql.refusal(Map.empty)(retype(gfund, "Stock"))
          freeStock   <- TestSql.refusal(own)(retype(free, "Stock"))
          globalFree  <- TestSql.refusal(Map.empty)(retype(gfree, "Stock"))
        } yield assertTrue(
          toStock.contains(TestSql.foreignKey(Parent)),
          toFiat.contains(TestSql.foreignKey(Parent)),
          globalStock.contains(TestSql.foreignKey(Parent)),
          freeStock.isEmpty,
          globalFree.isEmpty
        )
      },
      test("the distribution tables follow the asset policies: global rows are read-only in a wallet, custom rows private") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, ww) <- member(routes, "alice")
          (_, xw) <- member(routes, "bob")
          uah     <- global(a, "Fiat", "UAH")
          gfund   <- global(a, "Fund", "INZHUR")
          fund    <- custom(w, "Fund", "ULIS")
          _       <- a.put(s"/api/admin/assets/$gfund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          _       <- w.put(s"/api/assets/$fund/distributions", body("Monthly", List(pay(uah, "2026-07-20", "1"))))
          mine    <- TestSql.asApp(Map("app.wallet_id" -> ww))("SELECT count(*) FROM distributions")
          mineP   <- TestSql.asApp(Map("app.wallet_id" -> ww))("SELECT count(*) FROM distribution_payments")
          theirs  <- TestSql.asApp(Map("app.wallet_id" -> xw))("SELECT count(*) FROM distributions")
          theirsP <- TestSql.asApp(Map("app.wallet_id" -> xw))("SELECT count(*) FROM distribution_payments")
          updated <-
            TestSql.asApp(Map("app.wallet_id" -> ww))(s"UPDATE distribution_payments SET amount = 5 WHERE asset_id = $gfund RETURNING asset_id")
          deleted  <- TestSql.asApp(Map("app.wallet_id" -> ww))(s"DELETE FROM distributions WHERE asset_id = $gfund RETURNING asset_id")
          inserted <- TestSql.refusal(Map("app.wallet_id" -> ww))(insertPayment(gfund, "NULL", uah, "Global"))
          bare     <- custom(w, "Fund", "BARE")
          ownDist  <- TestSql.refusal(Map("app.wallet_id" -> ww))(insertDistributions(bare, "Fund", ww))
          stolen   <- TestSql.refusal(Map("app.wallet_id" -> xw))(insertDistributions(bare, "Fund", xw))
          badDates <- TestSql.refusal(Map.empty)(
            s"INSERT INTO distribution_payments (asset_id, wallet_id, pay_date, record_date, amount, payment_asset_id, payment_asset_scope) VALUES ($gfund, NULL, '2026-01-01', '2026-02-01', 1, $uah, 'Global')"
          )
          goodDates <- TestSql.refusal(Map.empty)(
            s"INSERT INTO distribution_payments (asset_id, wallet_id, pay_date, record_date, amount, payment_asset_id, payment_asset_scope) VALUES ($gfund, NULL, '2026-02-01', '2026-01-01', 1, $uah, 'Global')"
          )
          system <- TestSql.executeAsApp(s"UPDATE distribution_payments SET amount = 2 WHERE asset_id = $gfund").either
        } yield assertTrue(
          mine == List("2"),
          mineP == List("2"),
          theirs == List("1"),
          theirsP == List("1"),
          updated.isEmpty,
          deleted.isEmpty,
          inserted.map(_.state).contains(TestSql.PolicyViolation),
          ownDist.isEmpty,
          stolen.contains(TestSql.foreignKey(Parent)),
          badDates.map(_.state).contains("23514"),
          goodDates.isEmpty,
          system.isRight
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
