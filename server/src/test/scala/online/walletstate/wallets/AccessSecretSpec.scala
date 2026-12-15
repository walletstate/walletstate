package online.walletstate.wallets

import online.walletstate.wallets.access.domain.{AccessSecret, AccessTokenExpiry, AccessTokenName}
import zio.test.*

object AccessSecretSpec extends ZIOSpecDefault {

  def spec = suite("Access token secrets")(
    test("A secret is wsat_ and 43 base64url characters") {
      for {
        secret <- AccessSecret.generate
      } yield assertTrue(secret.value.matches("^wsat_[A-Za-z0-9_-]{43}$"), secret.value.length == 48)
    },
    test("Secrets differ") {
      for {
        a <- AccessSecret.generate
        b <- AccessSecret.generate
      } yield assertTrue(a.value != b.value)
    },
    test("The hash is the SHA-256 of the secret and the hint its last four characters") {
      val raw    = "wsat_" + "A" * 43
      val secret = AccessSecret.parse(raw).get
      assertTrue(
        secret.hash.length == 32,
        secret.hash.toList == java.security.MessageDigest.getInstance("SHA-256").digest(raw.getBytes("UTF-8")).toList,
        secret.hint == "AAAA"
      )
    },
    test("The secret never shows in toString") {
      for {
        secret <- AccessSecret.generate
      } yield assertTrue(!secret.toString.contains(secret.value), !secret.toString.contains(secret.hint) || secret.toString == "AccessSecret(***)")
    },
    test("Only the right shape is a secret") {
      assertTrue(
        AccessSecret.parse("wsat_short").isEmpty,
        AccessSecret.parse("xsat_" + "A" * 43).isEmpty,
        AccessSecret.parse("wsat_" + "A" * 44).isEmpty,
        AccessSecret.parse("eyJhbGciOiJIUzUxMiJ9.e30.x").isEmpty,
        AccessSecret.parse("wsat_" + "+" * 43).isEmpty
      )
    },
    test("A name is 1 to 64 characters after trimming") {
      assertTrue(
        AccessTokenName.from("  Claude Code ").exists(_.value == "Claude Code"),
        AccessTokenName.from("   ").isEmpty,
        AccessTokenName.from("x" * 64).isDefined,
        AccessTokenName.from("x" * 65).isEmpty
      )
    },
    test("Expiry is 30, 90, 365 days or none") {
      val ok = List(Some(30), Some(90), Some(365), None).forall(d => AccessTokenExpiry.constraint.validate(d).toOption.isDefined)
      assertTrue(ok, AccessTokenExpiry.constraint.validate(Some(7)).toOption.isEmpty)
    }
  )
}
