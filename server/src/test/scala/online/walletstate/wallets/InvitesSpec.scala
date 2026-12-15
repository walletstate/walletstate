package online.walletstate.wallets

import online.walletstate.common.ids.Snowflake
import online.walletstate.testkit.{TestApp, TestPostgres, TestResponse, TestSql}
import zio.*
import zio.http.*
import zio.test.*

object InvitesSpec extends ZIOSpecDefault {

  private def signedIn(routes: Routes[Any, Response], username: String) =
    TestApp.caller(routes).tap(_.register(username))

  private def invite(c: TestApp.Caller): Task[String] = c.post("/api/wallets/current/invites").map(_.str("code").get)

  private def join(c: TestApp.Caller, code: String): Task[TestResponse] = c.post("/api/wallets/join", s"""{"code":"$code"}""")

  private def roles(wallet: String): Task[List[String]] =
    TestSql.strings(s"SELECT role FROM wallet_users WHERE wallet_id = $wallet ORDER BY role")

  private def expire(code: String, validTo: String = "2026-11-23T10:00:00Z"): Task[Unit] =
    TestSql.execute(s"UPDATE wallet_invites SET valid_to = '$validTo' WHERE code = '$code'")

  /** The owner's wallet, and a signed-in member of it who is not the owner. */
  private def shared(routes: Routes[Any, Response]) =
    for {
      owner  <- signedIn(routes, "john")
      wallet <- owner.createWallet("Домашній")
      member <- signedIn(routes, "alice")
      code   <- invite(owner)
      _      <- join(member, code)
    } yield (owner, member, wallet.str("id").get)

  def spec =
    (suite("Wallet invites")(
      suite("Create an invite")(
        test("Member creates an invite") {
          for {
            routes         <- TestApp.routes()
            (_, member, _) <- shared(routes)
            r              <- member.post("/api/wallets/current/invites")
          } yield assertTrue(
            r.status == Status.Created,
            r.str("code").exists(_.matches("^[A-HJ-NP-Z2-9]{12}$")),
            r.str("validTo").contains("2026-11-24T10:00:00Z")
          )
        },
        test("Invite needs a wallet context") {
          for {
            routes <- TestApp.routes()
            c      <- signedIn(routes, "john")
            r      <- c.post("/api/wallets/current/invites")
            count  <- TestSql.count("wallet_invites")
          } yield assertTrue(r.status == Status.Unauthorized, r.str("error").contains("WalletContextRequired"), count == 0)
        },
        test("Earlier invites stay valid") {
          for {
            routes <- TestApp.routes()
            owner  <- signedIn(routes, "john")
            _      <- owner.createWallet("Домашній")
            a      <- invite(owner)
            b      <- invite(owner)
            u1     <- signedIn(routes, "alice")
            u2     <- signedIn(routes, "bob")
            ra     <- join(u1, a)
            rb     <- join(u2, b)
          } yield assertTrue(a != b, ra.status == Status.Ok, rb.status == Status.Ok)
        },
        test("Creating an invite touches only the current wallet") {
          for {
            routes      <- TestApp.routes()
            c           <- signedIn(routes, "john")
            a           <- c.createWallet("Перший")
            oldA        <- invite(c)
            liveA       <- invite(c)
            b           <- c.createWallet("Другий")
            oldB        <- invite(c)
            _           <- expire(oldA)
            _           <- expire(oldB)
            _           <- c.post(s"/api/wallets/${a.str("id").get}/enter")
            created     <- c.post("/api/wallets/current/invites")
            codes       <- TestSql.strings("SELECT code FROM wallet_invites")
            walletOfNew <- TestSql.strings(s"SELECT wallet_id FROM wallet_invites WHERE code = '${created.str("code").get}'")
          } yield assertTrue(
            !codes.contains(oldA),
            codes.contains(oldB),
            codes.contains(liveA),
            codes.contains(created.str("code").get),
            codes.size == 3,
            walletOfNew == List(a.str("id").get),
            b.str("id").isDefined
          )
        }
      ),
      suite("Join a wallet by code")(
        test("User joins with a code") {
          for {
            routes  <- TestApp.routes()
            owner   <- signedIn(routes, "john")
            wallet  <- owner.createWallet("Домашній")
            code    <- invite(owner)
            u       <- signedIn(routes, "alice")
            before  <- u.get("/api/auth/session")
            r       <- join(u, code.toLowerCase.grouped(4).mkString("-"))
            after   <- u.get("/api/auth/session")
            list    <- u.get("/api/wallets")
            current <- u.get("/api/wallets/current")
            id = wallet.str("id").get
            rs    <- roles(id)
            count <- TestSql.count("wallet_invites")
          } yield assertTrue(
            r.status == Status.Ok,
            r.str("id").contains(id),
            rs == List("Member", "Owner"),
            after.str("walletId").contains(id),
            after.str("expiresAt") == before.str("expiresAt"),
            TestApp.setCookie(r).exists(_.content.nonEmpty),
            list.body.contains(id) && list.body.contains("\"role\":\"Member\""),
            current.str("id").contains(id),
            count == 0
          )
        },
        test("Code works once") {
          for {
            routes <- TestApp.routes()
            owner  <- signedIn(routes, "john")
            wallet <- owner.createWallet("Домашній")
            code   <- invite(owner)
            a      <- signedIn(routes, "alice")
            b      <- signedIn(routes, "bob")
            _      <- join(a, code)
            r      <- join(b, code)
            rs     <- roles(wallet.str("id").get)
          } yield assertTrue(
            r.status == Status.NotFound,
            r.str("error").contains("InviteNotFound"),
            TestApp.setCookie(r).isEmpty,
            rs == List("Member", "Owner")
          )
        },
        test("Two users join with one code at the same time") {
          for {
            routes <- TestApp.routes()
            owner  <- signedIn(routes, "john")
            wallet <- owner.createWallet("Домашній")
            code   <- invite(owner)
            a      <- signedIn(routes, "alice")
            b      <- signedIn(routes, "bob")
            rs     <- ZIO.collectAllPar(List(join(a, code), join(b, code)))
            roles  <- roles(wallet.str("id").get)
          } yield assertTrue(
            rs.map(_.status).sortBy(_.code) == List(Status.Ok, Status.NotFound),
            rs.flatMap(_.str("error")) == List("InviteNotFound"),
            roles == List("Member", "Owner")
          )
        },
        test("Expired code") {
          for {
            routes <- TestApp.routes()
            owner  <- signedIn(routes, "john")
            wallet <- owner.createWallet("Домашній")
            now    <- invite(owner)
            past   <- invite(owner)
            _      <- expire(now)
            _      <- expire(past, "2026-11-22T10:00:00Z")
            u      <- signedIn(routes, "alice")
            r1     <- join(u, now)
            r2     <- join(u, past)
            rs     <- roles(wallet.str("id").get)
            count  <- TestSql.count("wallet_invites")
          } yield assertTrue(
            r1.status == Status.Forbidden,
            r1.str("error").contains("InviteExpired"),
            r2.str("error").contains("InviteExpired"),
            TestApp.setCookie(r1).isEmpty,
            !r1.body.contains(wallet.str("id").get),
            !r1.body.contains("Домашній"),
            !r1.body.contains(now),
            rs == List("Owner"),
            count == 2
          )
        },
        test("Unknown and malformed codes") {
          for {
            routes  <- TestApp.routes()
            u       <- signedIn(routes, "alice")
            unknown <- join(u, "K7MPQ2RTX9AB")
            bad     <- join(u, "abc")
          } yield assertTrue(
            unknown.status == Status.NotFound,
            unknown.str("error").contains("InviteNotFound"),
            !unknown.body.contains("K7MPQ2RTX9AB"),
            bad.status == Status.BadRequest,
            bad.str("error").contains("ValidationFailed"),
            bad.at("details", "fields").exists(_.toString.contains("\"field\":\"code\""))
          )
        },
        test("Member uses a code of their own wallet") {
          for {
            routes                  <- TestApp.routes()
            (owner, member, wallet) <- shared(routes)
            code                    <- invite(owner)
            r                       <- join(member, code)
            ro                      <- join(owner, code)
            other                   <- signedIn(routes, "bob")
            rb                      <- join(other, code)
            rs                      <- roles(wallet)
            count                   <- TestSql.count("wallet_invites")
          } yield assertTrue(
            r.status == Status.Conflict,
            r.str("error").contains("AlreadyWalletMember"),
            r.str("details", "wallet").contains(wallet),
            ro.status == Status.Conflict,
            TestApp.setCookie(r).isEmpty,
            rb.status == Status.Ok,
            rs == List("Member", "Member", "Owner"),
            count == 0
          )
        },
        test("A refused join leaves the invite usable") {
          for {
            routes                  <- TestApp.routes()
            (owner, member, wallet) <- shared(routes)
            code                    <- invite(owner)
            refused                 <- join(member, code)
            count                   <- TestSql.count("wallet_invites")
            other                   <- signedIn(routes, "bob")
            ok                      <- join(other, code)
            rs                      <- roles(wallet)
          } yield assertTrue(refused.status == Status.Conflict, count == 1, ok.status == Status.Ok, rs.size == 3)
        },
        test("Joining with registration closed") {
          for {
            open   <- TestApp.routes()
            owner  <- signedIn(open, "john")
            wallet <- owner.createWallet("Домашній")
            code   <- invite(owner)
            _      <- signedIn(open, "alice")
            closed <- TestApp.routes(registrationEnabled = false)
            u      <- TestApp.caller(closed)
            _      <- u.signIn("alice")
            reg    <- u.register("carol")
            r      <- join(u, code)
            rs     <- roles(wallet.str("id").get)
          } yield assertTrue(reg.status == Status.Forbidden, r.status == Status.Ok, rs == List("Member", "Owner"))
        },
        test("Joining needs sign-in") {
          for {
            routes <- TestApp.routes()
            owner  <- signedIn(routes, "john")
            _      <- owner.createWallet("Домашній")
            code   <- invite(owner)
            anon   <- TestApp.caller(routes)
            r      <- join(anon, code)
            count  <- TestSql.count("wallet_invites")
            u      <- signedIn(routes, "alice")
            ok     <- join(u, code)
          } yield assertTrue(r.status == Status.Unauthorized, count == 1, ok.status == Status.Ok)
        }
      ),
      suite("Rename is Owner only")(
        test("Member cannot rename the wallet") {
          for {
            routes         <- TestApp.routes()
            (_, member, _) <- shared(routes)
            r              <- member.put("/api/wallets/current", """{"name":"Сімейний","zone":"Europe/Lisbon","displayAsset":null}""")
            after          <- member.get("/api/wallets/current")
          } yield assertTrue(
            r.status == Status.Forbidden,
            r.str("error").contains("NotWalletOwner"),
            after.str("name").contains("Домашній"),
            after.str("zone").contains("Europe/Kyiv")
          )
        },
        test("Member changes the zone and keeps the name") {
          for {
            routes         <- TestApp.routes()
            (_, member, _) <- shared(routes)
            r              <- member.put("/api/wallets/current", """{"name":" Домашній ","zone":"Europe/Lisbon","displayAsset":null}""")
            after          <- member.get("/api/wallets/current")
          } yield assertTrue(r.status == Status.Ok, r.str("zone").contains("Europe/Lisbon"), after.str("name").contains("Домашній"))
        },
        test("Validation comes before the owner check, which comes before the reporting currency") {
          for {
            routes             <- TestApp.routes()
            (owner, member, _) <- shared(routes)
            invalid            <- member.put("/api/wallets/current", """{"name":"  ","zone":"Europe/Lisbon","displayAsset":null}""")
            notOwner           <- member.put("/api/wallets/current", """{"name":"Сімейний","zone":"Europe/Lisbon","displayAsset":"12345"}""")
            asset              <- member.put("/api/wallets/current", """{"name":"Домашній","zone":"Europe/Lisbon","displayAsset":"12345"}""")
            renamed            <- owner.put("/api/wallets/current", """{"name":"Сімейний","zone":"Europe/Kyiv","displayAsset":null}""")
          } yield assertTrue(
            invalid.status == Status.BadRequest,
            notOwner.str("error").contains("NotWalletOwner"),
            asset.str("error").contains("DisplayAssetNotEnabled"),
            renamed.status == Status.Ok,
            renamed.str("name").contains("Сімейний")
          )
        }
      )
    ) @@ TestAspect.before(TestClock.setTime(TestApp.Now)) @@ TestPostgres.isolated @@ TestAspect.sequential)
      .provideShared(TestPostgres.layer.orDie, ZLayer(Snowflake.make(0L)).orDie)
}
