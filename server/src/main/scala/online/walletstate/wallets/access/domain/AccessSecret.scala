package online.walletstate.wallets.access.domain

import zio.*

import java.nio.charset.StandardCharsets
import java.security.{MessageDigest, SecureRandom}
import java.util.Base64

/** The secret of an access token: `wsat_` and 43 base64url characters of 32 random bytes. It never prints. */
final class AccessSecret private (secret: String) {
  def value: String = secret

  /** SHA-256 of the secret, what is stored and looked up. */
  def hash: Array[Byte] = MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8))

  /** The last four characters, to tell tokens apart in a list. */
  def hint: String = secret.takeRight(4)

  override def toString: String = "AccessSecret(***)"
}

object AccessSecret {
  val Prefix = "wsat_"

  private val Shape  = "^wsat_[A-Za-z0-9_-]{43}$".r
  private val random = new SecureRandom()

  /** A secret from a secure random generator, not ZIO's `Random`: it is a credential. */
  val generate: UIO[AccessSecret] = ZIO.succeed {
    val bytes = new Array[Byte](32)
    random.nextBytes(bytes)
    new AccessSecret(Prefix + Base64.getUrlEncoder.withoutPadding.encodeToString(bytes))
  }

  def parse(raw: String): Option[AccessSecret] = Option.when(Shape.matches(raw))(new AccessSecret(raw))
}
