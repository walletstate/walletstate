package online.walletstate.common.http

import zio.*
import zio.config.*
import zio.config.magnolia.deriveConfig

final case class HttpConfig(port: Int)

object HttpConfig {
  val config: Config[HttpConfig] = deriveConfig[HttpConfig].mapKey(toKebabCase).nested("http")

  val layer: ZLayer[Any, Config.Error, HttpConfig] = ZLayer(ZIO.config(config))
}
