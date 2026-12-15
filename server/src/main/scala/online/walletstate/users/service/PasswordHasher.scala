package online.walletstate.users.service

import de.mkammerer.argon2.{Argon2, Argon2Factory}
import online.walletstate.users.api.Password
import zio.*

/** argon2id with a self-describing encoded hash (salt and cost inside). */
trait PasswordHasher {
  def hash(password: Password): UIO[String]
  def verify(hash: String, password: Password): UIO[Boolean]

  /** Spends the same time as a real check, for usernames that do not exist. */
  def verifyDummy(password: Password): UIO[Unit]
}

object PasswordHasher {

  private val Encoded =
    """^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$""".r

  private def decodedLength(base64: String): Int = base64.length * 3 / 4

  /**
   * Whether `hash` is an argon2id hash in the encoded form `hash` and `verify` use, with parameters and lengths the argon2 library accepts: it
   * answers `false` instead of failing for an unusable hash, so the limits are checked here.
   */
  def isValidHash(hash: String): Boolean =
    hash match {
      case Encoded(version, memory, iterations, lanes, salt, digest) =>
        val numbers = List(version, memory, iterations, lanes).map(_.toLongOption)
        numbers.forall(_.isDefined) && {
          val List(v, m, t, p) = numbers.flatten
          (v == 16L || v == 19L) && t >= 1 && p >= 1 && p <= 0xffffff && m >= 8 * p && m <= Int.MaxValue &&
          decodedLength(salt) >= 8 && decodedLength(digest) >= 4 &&
          scala.util.Try(Argon2Factory.create(Argon2Factory.Argon2Types.ARGON2id).verify(hash, "probe".toCharArray)).isSuccess
        }
      case _ => false
    }

  final case class Live(config: UsersConfig, dummy: String) extends PasswordHasher {
    private def argon2: Argon2 = Argon2Factory.create(Argon2Factory.Argon2Types.ARGON2id)

    def hash(password: Password): UIO[String] =
      ZIO.attemptBlocking {
        val chars = password.chars
        try argon2.hash(config.argon2Iterations, config.argon2MemoryKib, config.argon2Parallelism, chars)
        finally java.util.Arrays.fill(chars, '\u0000')
      }.orDie

    def verify(hash: String, password: Password): UIO[Boolean] =
      ZIO.attemptBlocking {
        val chars = password.chars
        try argon2.verify(hash, chars)
        finally java.util.Arrays.fill(chars, '\u0000')
      }.orDie

    def verifyDummy(password: Password): UIO[Unit] = verify(dummy, password).unit
  }

  def make(config: UsersConfig): UIO[PasswordHasher] =
    Live(config, "").hash(Password.unchecked("dummy password for timing")).map(Live(config, _))

  val layer: ZLayer[UsersConfig, Nothing, PasswordHasher] = ZLayer(ZIO.serviceWithZIO[UsersConfig](make))
}
