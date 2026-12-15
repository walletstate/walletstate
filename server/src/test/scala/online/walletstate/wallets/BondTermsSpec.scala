package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.json.ast.Json
import zio.test.*

object BondTermsSpec extends ZIOSpecDefault {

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

  private def coupon(date: String, amount: String) = s"""{"date":"$date","amount":"$amount"}"""

  private def terms(
      face: String,
      value: String = "1000",
      issued: String = "2024-01-10",
      matures: String = "2026-12-09",
      coupons: List[String] = List(coupon("2026-06-10", "82.85"), coupon("2026-12-09", "82.85"))
  ): String =
    s"""{"faceValue":"$value","faceAsset":"$face","issuedOn":"$issued","maturesOn":"$matures","coupons":[${coupons.mkString(",")}]}"""

  private def fixture = TestApp.routes()

  private def insertTerms(asset: String, wallet: String, face: String, scope: String): String =
    s"INSERT INTO bond_terms (asset_id, wallet_id, face_asset_id, face_asset_scope, face_value, issued_on, matures_on, updated_at) VALUES ($asset, $wallet, $face, '$scope', 1, '2024-01-01', '2025-01-01', now())"

  private def insertCoupon(asset: String, wallet: String, date: String): String =
    s"INSERT INTO bond_coupons (asset_id, wallet_id, pay_date, amount) VALUES ($asset, $wallet, '$date', 1)"

  private val TermsAsset = "bond_terms_asset_id_owner_id_asset_type_fkey"
  private val TermsFace  = "bond_terms_face_asset_id_face_asset_owner_id_fkey"
  private val Coupons    = "bond_coupons_asset_id_owner_id_fkey"

  def spec =
    (suite("Bond terms")(
      test("an administrator sets the terms of a global bond, every wallet reads them, members cannot change them") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          (w, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          uah    <- global(a, "Fiat", "UAH")
          bond   <- global(a, "Bond", "UA4000238968")
          set    <- a.put(s"/api/admin/assets/$bond/bond", terms(uah, coupons = List(coupon("2026-12-09", "82.85"), coupon("2026-06-10", "82.85"))))
          adm    <- a.get(s"/api/admin/assets/$bond/bond")
          byW    <- w.get(s"/api/assets/$bond/bond")
          byX    <- x.get(s"/api/assets/$bond/bond")
          put    <- w.put(s"/api/assets/$bond/bond", terms(uah))
          del    <- w.delete(s"/api/assets/$bond/bond")
          after  <- w.get(s"/api/assets/$bond/bond")
          gone   <- a.delete(s"/api/admin/assets/$bond/bond")
          none   <- w.get(s"/api/assets/$bond/bond")
          rows   <- TestSql.count("bond_terms")
          cpns   <- TestSql.count("bond_coupons")
        } yield assertTrue(
          set.status == Status.Ok,
          set.str("asset").contains(bond),
          set.str("faceValue").contains("1000"),
          set.str("faceAsset").contains(uah),
          set.str("issuedOn").contains("2024-01-10"),
          set.at("coupons").exists(_.toString == """[{"date":"2026-06-10","amount":"82.85"},{"date":"2026-12-09","amount":"82.85"}]"""),
          adm.body == set.body,
          byW.body == set.body,
          byX.body == set.body,
          put.status == Status.NotFound,
          put.str("error").contains("AssetNotFound"),
          del.status == Status.NotFound,
          del.str("error").contains("AssetNotFound"),
          after.status == Status.Ok,
          gone.status == Status.NoContent,
          none.status == Status.NotFound,
          none.str("error").contains("BondTermsNotFound"),
          rows == 0,
          cpns == 0
        )
      },
      test("a member sets the terms of a custom bond, replaces and removes them; another wallet cannot see them") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          (x, _) <- member(routes, "bob")
          usd    <- custom(w, "Fiat", "USD")
          bond   <- custom(w, "Bond", "UZ")
          before <- w.get(s"/api/assets/$bond/bond")
          set    <- w.put(s"/api/assets/$bond/bond", terms(usd, value = "100", coupons = List(coupon("2026-06-10", "4.25"))))
          again  <- w.put(s"/api/assets/$bond/bond", terms(usd, value = "200", coupons = Nil))
          read   <- w.get(s"/api/assets/$bond/bond")
          other  <- x.get(s"/api/assets/$bond/bond")
          theirs <- x.put(s"/api/assets/$bond/bond", terms(usd))
          viaAdm <- admin(routes, "root").flatMap(_.get(s"/api/admin/assets/$bond/bond"))
          del    <- w.delete(s"/api/assets/$bond/bond")
          twice  <- w.delete(s"/api/assets/$bond/bond")
          rows   <- TestSql.count("bond_terms")
          cpns   <- TestSql.count("bond_coupons")
        } yield assertTrue(
          before.status == Status.NotFound,
          before.str("error").contains("BondTermsNotFound"),
          set.status == Status.Ok,
          set.at("coupons").exists(_.toString == """[{"date":"2026-06-10","amount":"4.25"}]"""),
          again.status == Status.Ok,
          read.str("faceValue").contains("200"),
          read.at("coupons").contains(Json.Arr()),
          other.status == Status.NotFound,
          other.str("error").contains("AssetNotFound"),
          theirs.str("error").contains("AssetNotFound"),
          viaAdm.str("error").contains("AssetNotFound"),
          del.status == Status.NoContent,
          twice.status == Status.NotFound,
          twice.str("error").contains("BondTermsNotFound"),
          rows == 0,
          cpns == 0
        )
      },
      test("terms only go on bonds") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          usd    <- custom(w, "Fiat", "USD")
          flat   <- custom(w, "RealEstate", "FLAT")
          r      <- w.put(s"/api/assets/$flat/bond", terms(usd))
          rows   <- TestSql.count("bond_terms")
        } yield assertTrue(r.status == Status.Conflict, r.str("error").contains("BondAssetInvalid"), rows == 0)
      },
      test("the face asset is an active asset that is not a bond, global for a global bond") {
        for {
          routes      <- fixture
          a           <- admin(routes, "root")
          (w, _)      <- member(routes, "alice")
          (x, _)      <- member(routes, "bob")
          uah         <- global(a, "Fiat", "UAH")
          gbond       <- global(a, "Bond", "UA4000238968")
          mine        <- custom(w, "Fiat", "MYC")
          theirs      <- custom(x, "Fiat", "THEIRS")
          bond        <- custom(w, "Bond", "UZ")
          other       <- custom(w, "Bond", "UZ2")
          retire      <- custom(w, "Fiat", "OLD")
          viaMine     <- a.put(s"/api/admin/assets/$gbond/bond", terms(mine))
          viaBond     <- a.put(s"/api/admin/assets/$gbond/bond", terms(gbond))
          unknown     <- a.put(s"/api/admin/assets/$gbond/bond", terms("12345"))
          globalOk    <- w.put(s"/api/assets/$bond/bond", terms(uah))
          customOk    <- w.put(s"/api/assets/$bond/bond", terms(mine))
          foreign     <- w.put(s"/api/assets/$bond/bond", terms(theirs))
          asBond      <- w.put(s"/api/assets/$bond/bond", terms(other))
          _           <- w.put(s"/api/assets/$other/bond", terms(retire))
          _           <- w.put(s"/api/assets/$retire", assetBody("Fiat", "OLD", isActive = Some(false)))
          retiredNew  <- w.put(s"/api/assets/$bond/bond", terms(retire))
          retiredKept <- w.put(s"/api/assets/$other/bond", terms(retire, value = "500"))
          rows        <- TestSql.count("bond_terms")
        } yield assertTrue(
          List(viaMine, viaBond, unknown, foreign, asBond, retiredNew).forall(r =>
            r.status == Status.Conflict && r.str("error").contains("BondFaceAssetInvalid")
          ),
          globalOk.status == Status.Ok,
          customOk.status == Status.Ok,
          retiredKept.status == Status.Ok,
          rows == 2
        )
      },
      test("a coupon allows eight decimal places, a face value only the face asset's scale, both refused naming the field") {
        for {
          routes   <- fixture
          (w, _)   <- member(routes, "alice")
          uah      <- custom(w, "Fiat", "UAH")
          yen      <- custom(w, "Fiat", "JPY", scale = Some(0))
          bond     <- custom(w, "Bond", "UZ")
          rate     <- w.put(s"/api/assets/$bond/bond", terms(uah, coupons = List(coupon("2026-06-10", "82.855"))))
          byCoupon <- w.put(s"/api/assets/$bond/bond", terms(uah, coupons = List(coupon("2026-06-10", "82.855000001"))))
          read     <- w.get(s"/api/assets/$bond/bond")
          face     <- w.put(s"/api/assets/$bond/bond", terms(uah, value = "1000.005"))
          fine     <- w.put(s"/api/assets/$bond/bond", terms(uah, value = "1000.10", coupons = List(coupon("2026-06-10", "82.8500"))))
          whole    <- w.put(s"/api/assets/$bond/bond", terms(yen, value = "1000", coupons = List(coupon("2026-06-10", "83"))))
          part     <- w.put(s"/api/assets/$bond/bond", terms(yen, coupons = List(coupon("2026-06-10", "83.123456789"))))
        } yield assertTrue(
          rate.status == Status.Ok,
          read.at("coupons").exists(_.toString.contains(""""amount":"82.855"""")),
          byCoupon.status == Status.Conflict,
          byCoupon.str("error").contains("BondTermsAmountsInvalid"),
          byCoupon.at("details", "field").contains(Json.Str("coupons[0].amount")),
          face.str("error").contains("BondTermsAmountsInvalid"),
          face.at("details", "field").contains(Json.Str("faceValue")),
          fine.status == Status.Ok,
          whole.status == Status.Ok,
          part.at("details", "field").contains(Json.Str("coupons[0].amount"))
        )
      },
      test("a face asset with a scale above eight accepts amounts up to that scale") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          eth    <- custom(w, "Crypto", "ETH", scale = Some(18))
          bond   <- custom(w, "Bond", "UZ")
          ok     <- w.put(s"/api/assets/$bond/bond", terms(eth, value = "1000.123456789012", coupons = List(coupon("2026-06-10", "82.123456789012"))))
          read   <- w.get(s"/api/assets/$bond/bond")
          tkn    <- custom(w, "Crypto", "TKN", scale = Some(10))
          bad    <- w.put(s"/api/assets/$bond/bond", terms(tkn, coupons = List(coupon("2026-06-10", "82.12345678901"))))
        } yield assertTrue(
          ok.status == Status.Ok,
          read.at("coupons").exists(_.toString.contains(""""amount":"82.123456789012"""")),
          bad.status == Status.Conflict,
          bad.at("details", "field").contains(Json.Str("coupons[0].amount"))
        )
      },
      test("an amount error names the coupon's index in the request, whatever the date order") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          uah    <- custom(w, "Fiat", "UAH")
          bond   <- custom(w, "Bond", "UZ")
          r      <- w.put(s"/api/assets/$bond/bond", terms(uah, coupons = List(coupon("2026-12-09", "82.855000001"), coupon("2026-06-10", "82.85"))))
          ok     <- w.put(s"/api/assets/$bond/bond", terms(uah, coupons = List(coupon("2026-12-09", "82.85"), coupon("2026-06-10", "82.85"))))
        } yield assertTrue(
          r.at("details", "field").contains(Json.Str("coupons[0].amount")),
          ok.at("coupons").exists(_.toString.startsWith("""[{"date":"2026-06-10""""))
        )
      },
      test("an asset keeps the type Bond while it has terms, and cannot become a bond while it is a face asset") {
        for {
          routes    <- fixture
          (w, _)    <- member(routes, "alice")
          uah       <- custom(w, "Fiat", "UAH")
          bond      <- custom(w, "Bond", "UZ")
          free      <- custom(w, "Bond", "FREE")
          _         <- w.put(s"/api/assets/$bond/bond", terms(uah))
          toStock   <- w.put(s"/api/assets/$bond", assetBody("Stock", "UZ", isActive = Some(true)))
          renamed   <- w.put(s"/api/assets/$bond", assetBody("Bond", "UZ2", isActive = Some(true)))
          faceBond  <- w.put(s"/api/assets/$uah", assetBody("Bond", "UAH", isActive = Some(true)))
          faceOther <- w.put(s"/api/assets/$uah", assetBody("Crypto", "UAH", isActive = Some(true)))
          freeStock <- w.put(s"/api/assets/$free", assetBody("Stock", "FREE", isActive = Some(true)))
          kept      <- w.get(s"/api/assets/$bond")
        } yield assertTrue(
          List(toStock, faceBond).forall(r => r.status == Status.Conflict && r.str("error").contains("AssetTypeLocked")),
          renamed.status == Status.Ok,
          faceOther.status == Status.Ok,
          freeStock.status == Status.Ok,
          kept.str("type").contains("Bond")
        )
      },
      test("invalid fields are reported together and nothing is stored") {
        for {
          routes <- fixture
          (w, _) <- member(routes, "alice")
          uah    <- custom(w, "Fiat", "UAH")
          bond   <- custom(w, "Bond", "UZ")
          r      <- w.put(
            s"/api/assets/$bond/bond",
            terms(
              uah,
              value = "0",
              issued = "2026-01-10",
              matures = "2025-12-01",
              coupons = List(coupon("2026-06-10", "82.85"), coupon("2026-06-10", "82.85"))
            )
          )
          bad  <- w.put(s"/api/assets/$bond/bond", """{"faceValue":"1"}""")
          rows <- TestSql.count("bond_terms")
        } yield assertTrue(
          r.status == Status.BadRequest,
          r.str("error").contains("ValidationFailed"),
          violated(r) == List("coupons[1].date", "faceValue", "maturesOn"),
          bad.status == Status.BadRequest,
          rows == 0
        )
      },
      test("an unknown asset is not found") {
        for {
          routes <- fixture
          a      <- admin(routes, "root")
          (w, _) <- member(routes, "alice")
          uah    <- custom(w, "Fiat", "UAH")
          get    <- w.get("/api/assets/12345/bond")
          put    <- w.put("/api/assets/12345/bond", terms(uah))
          adm    <- a.get("/api/admin/assets/12345/bond")
          non    <- w.get(s"/api/admin/assets/$uah/bond")
        } yield assertTrue(
          get.str("error").contains("AssetNotFound"),
          put.str("error").contains("AssetNotFound"),
          adm.str("error").contains("AssetNotFound"),
          non.status == Status.Forbidden,
          non.str("error").contains("AdminRequired")
        )
      },
      test("the database refuses terms on a type or an owner other than the asset's, for custom and global bonds") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, ww) <- member(routes, "alice")
          (_, xw) <- member(routes, "bob")
          uah     <- global(a, "Fiat", "UAH")
          gbond   <- global(a, "Bond", "UA4000238968")
          gother  <- global(a, "Bond", "UA4000238969")
          bond    <- custom(w, "Bond", "UZ")
          other   <- custom(w, "Bond", "UZ2")
          fiat    <- custom(w, "Fiat", "USD")
          own    = Map("app.wallet_id" -> ww)
          theirs = Map("app.wallet_id" -> xw)
          customFine   <- TestSql.refusal(own)(insertTerms(other, ww, uah, "Global"))
          notBond      <- TestSql.refusal(own)(insertTerms(fiat, ww, uah, "Global"))
          notGlobal    <- TestSql.refusal(Map.empty)(insertTerms(uah, "NULL", uah, "Global"))
          anotherOwner <- TestSql.refusal(theirs)(insertTerms(other, xw, uah, "Global"))
          asGlobal     <- TestSql.refusal(Map.empty)(insertTerms(other, "NULL", uah, "Global"))
          globalFine   <- TestSql.refusal(Map.empty)(insertTerms(gother, "NULL", uah, "Global"))
          asCustom     <- TestSql.refusal(own)(insertTerms(gother, ww, uah, "Global"))
          _            <- a.put(s"/api/admin/assets/$gbond/bond", terms(uah))
          _            <- w.put(s"/api/assets/$bond/bond", terms(uah))
          wallet       <- TestSql.refusal(own)(insertCoupon(gbond, ww, "2026-01-01"))
          globalCoupon <- TestSql.refusal(Map.empty)(insertCoupon(gbond, "NULL", "2026-01-01"))
          ownCoupon    <- TestSql.refusal(own)(insertCoupon(bond, ww, "2026-01-01"))
          foreign      <- TestSql.refusal(theirs)(insertCoupon(bond, xw, "2026-01-01"))
          asGlobalCpn  <- TestSql.refusal(Map.empty)(insertCoupon(bond, "NULL", "2026-01-01"))
        } yield assertTrue(
          customFine.isEmpty,
          notBond.contains(TestSql.foreignKey(TermsAsset)),
          notGlobal.contains(TestSql.foreignKey(TermsAsset)),
          anotherOwner.contains(TestSql.foreignKey(TermsAsset)),
          asGlobal.contains(TestSql.foreignKey(TermsAsset)),
          globalFine.isEmpty,
          asCustom.contains(TestSql.foreignKey(TermsAsset)),
          wallet.contains(TestSql.foreignKey(Coupons)),
          globalCoupon.isEmpty,
          ownCoupon.isEmpty,
          foreign.contains(TestSql.foreignKey(Coupons)),
          asGlobalCpn.contains(TestSql.foreignKey(Coupons))
        )
      },
      test("the database refuses a face asset of another owner, for custom and global bonds") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, ww) <- member(routes, "alice")
          (x, _)  <- member(routes, "bob")
          uah     <- global(a, "Fiat", "UAH")
          gbond   <- global(a, "Bond", "UA4000238968")
          bond    <- custom(w, "Bond", "UZ")
          usd     <- custom(w, "Fiat", "USD")
          theirs  <- custom(x, "Fiat", "USD")
          own = Map("app.wallet_id" -> ww)
          customOwn    <- TestSql.refusal(own)(insertTerms(bond, ww, usd, "Wallet"))
          customGlobal <- TestSql.refusal(own)(insertTerms(bond, ww, uah, "Global"))
          alienWallet  <- TestSql.refusal(own)(insertTerms(bond, ww, theirs, "Wallet"))
          alienGlobal  <- TestSql.refusal(own)(insertTerms(bond, ww, theirs, "Global"))
          swapped      <- TestSql.refusal(own)(insertTerms(bond, ww, uah, "Wallet"))
          globalOwn    <- TestSql.refusal(Map.empty)(insertTerms(gbond, "NULL", uah, "Global"))
          globalCustom <- TestSql.refusal(Map.empty)(insertTerms(gbond, "NULL", usd, "Wallet"))
          globalAsOwn  <- TestSql.refusal(Map.empty)(insertTerms(gbond, "NULL", usd, "Global"))
          globalSwap   <- TestSql.refusal(Map.empty)(insertTerms(gbond, "NULL", uah, "Wallet"))
        } yield assertTrue(
          customOwn.isEmpty,
          customGlobal.isEmpty,
          alienWallet.contains(TestSql.foreignKey(TermsFace)),
          alienGlobal.contains(TestSql.foreignKey(TermsFace)),
          swapped.contains(TestSql.foreignKey(TermsFace)),
          globalOwn.isEmpty,
          globalCustom.map(_.state).contains(TestSql.NotNullViolation),
          globalAsOwn.contains(TestSql.foreignKey(TermsFace)),
          globalSwap.map(_.state).contains(TestSql.NotNullViolation)
        )
      },
      test("the database refuses changing the type of a bond that has terms") {
        for {
          routes  <- fixture
          a       <- admin(routes, "root")
          (w, ww) <- member(routes, "alice")
          uah     <- global(a, "Fiat", "UAH")
          gbond   <- global(a, "Bond", "UA4000238968")
          gfree   <- global(a, "Bond", "UA4000238969")
          bond    <- custom(w, "Bond", "UZ")
          free    <- custom(w, "Bond", "UZ2")
          _       <- a.put(s"/api/admin/assets/$gbond/bond", terms(uah))
          _       <- w.put(s"/api/assets/$bond/bond", terms(uah))
          own    = Map("app.wallet_id" -> ww)
          retype = (asset: String) => s"UPDATE assets SET type = 'Fund' WHERE id = $asset"
          retypedOwn    <- TestSql.refusal(own)(retype(bond))
          retypedGlobal <- TestSql.refusal(Map.empty)(retype(gbond))
          customFree    <- TestSql.refusal(own)(retype(free))
          globalFree    <- TestSql.refusal(Map.empty)(retype(gfree))
        } yield assertTrue(
          retypedOwn.contains(TestSql.foreignKey(TermsAsset)),
          retypedGlobal.contains(TestSql.foreignKey(TermsAsset)),
          customFree.isEmpty,
          globalFree.isEmpty
        )
      },
      test("the terms tables follow the asset policies: global rows are read-only in a wallet, custom rows private") {
        for {
          routes   <- fixture
          a        <- admin(routes, "root")
          (w, ww)  <- member(routes, "alice")
          (_, xw)  <- member(routes, "bob")
          uah      <- global(a, "Fiat", "UAH")
          gbond    <- global(a, "Bond", "UA4000238968")
          bond     <- custom(w, "Bond", "UZ")
          _        <- a.put(s"/api/admin/assets/$gbond/bond", terms(uah))
          _        <- w.put(s"/api/assets/$bond/bond", terms(uah))
          mine     <- TestSql.asApp(Map("app.wallet_id" -> ww))("SELECT count(*) FROM bond_terms")
          mineC    <- TestSql.asApp(Map("app.wallet_id" -> ww))("SELECT count(*) FROM bond_coupons")
          theirs   <- TestSql.asApp(Map("app.wallet_id" -> xw))("SELECT count(*) FROM bond_terms")
          theirsC  <- TestSql.asApp(Map("app.wallet_id" -> xw))("SELECT count(*) FROM bond_coupons")
          updated  <- TestSql.asApp(Map("app.wallet_id" -> ww))(s"UPDATE bond_coupons SET amount = 1 WHERE asset_id = $gbond RETURNING asset_id")
          deleted  <- TestSql.asApp(Map("app.wallet_id" -> ww))(s"DELETE FROM bond_terms WHERE asset_id = $gbond RETURNING asset_id")
          inserted <- TestSql.refusal(Map("app.wallet_id" -> ww))(insertCoupon(gbond, "NULL", "2026-01-01"))
          bare     <- custom(w, "Bond", "BARE")
          ownTerms <- TestSql.refusal(Map("app.wallet_id" -> ww))(insertTerms(bare, ww, uah, "Global"))
          stolen   <- TestSql.refusal(Map("app.wallet_id" -> xw))(insertTerms(bare, xw, uah, "Global"))
          system   <- TestSql.executeAsApp(s"UPDATE bond_coupons SET amount = 2 WHERE asset_id = $gbond").either
        } yield assertTrue(
          mine == List("2"),
          mineC == List("4"),
          theirs == List("1"),
          theirsC == List("2"),
          updated.isEmpty,
          deleted.isEmpty,
          inserted.map(_.state).contains(TestSql.PolicyViolation),
          ownTerms.isEmpty,
          stolen.contains(TestSql.foreignKey(TermsAsset)),
          system.isRight
        )
      }
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
