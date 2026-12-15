package online.walletstate.auth

import zio.*
import zio.config.*
import zio.config.magnolia.deriveConfig

final case class AuthConfig(tokenSecret: Config.Secret, defaultTtl: Duration, rememberMeTtl: Duration)

object AuthConfig {
  val config: Config[AuthConfig] = deriveConfig[AuthConfig].mapKey(toKebabCase).nested("auth")

  val layer: ZLayer[Any, Config.Error, AuthConfig] = ZLayer(ZIO.config(config))
}
