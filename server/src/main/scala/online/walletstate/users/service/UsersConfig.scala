package online.walletstate.users.service

import online.walletstate.users.api.Username
import zio.*

/** The account `BOOTSTRAP_ADMIN_USERNAME` and `BOOTSTRAP_ADMIN_PASSWORD_HASH` describe; the hash is stored as is. */
final case class BootstrapAdmin(username: Username, passwordHash: String)

final case class UsersConfig(
    registrationEnabled: Boolean,
    argon2MemoryKib: Int,
    argon2Iterations: Int,
    argon2Parallelism: Int,
    bootstrapAdmin: Option[BootstrapAdmin]
)

object UsersConfig {

  private def path(key: String): Chunk[String] = Chunk(key)

  private def blankAsUnset(value: Option[String]): Option[String] = value.filter(_.trim.nonEmpty)

  private val bootstrapAdmin: Config[Option[BootstrapAdmin]] = (Config.string("username").optional ++ Config.string("password-hash").optional).nested(
    "bootstrap-admin"
  ).mapOrFail { (username, hash) =>
    (blankAsUnset(username), blankAsUnset(hash)) match {
      case (None, None)    => Right(None)
      case (Some(_), None) =>
        Left(Config.Error.InvalidData(path("password-hash"), "BOOTSTRAP_ADMIN_PASSWORD_HASH is not set"))
      case (None, Some(_))                => Left(Config.Error.InvalidData(path("username"), "BOOTSTRAP_ADMIN_USERNAME is not set"))
      case (Some(rawName), Some(rawHash)) =>
        for {
          name <- Username
            .from(rawName)
            .toRight(
              Config.Error.InvalidData(
                path("username"),
                "BOOTSTRAP_ADMIN_USERNAME is not a valid username (3-32 of a-z, 0-9, '.', '_', '-')"
              )
            )
          hash <- Either.cond(
            PasswordHasher.isValidHash(rawHash.trim),
            rawHash.trim,
            Config.Error.InvalidData(path("password-hash"), "BOOTSTRAP_ADMIN_PASSWORD_HASH is not an argon2id hash")
          )
        } yield Some(BootstrapAdmin(name, hash))
    }
  }

  val config: Config[UsersConfig] =
    (Config.boolean("registration-enabled") ++ Config.int("argon2-memory-kib") ++ Config.int("argon2-iterations") ++
      Config.int("argon2-parallelism") ++ bootstrapAdmin).map(UsersConfig.apply).nested("users")

  val layer: ZLayer[Any, Config.Error, UsersConfig] = ZLayer(ZIO.config(config))
}
