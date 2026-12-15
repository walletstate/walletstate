package online.walletstate.common.db

import zio.*
import zio.config.*
import zio.config.magnolia.deriveConfig

final case class DbConfig(host: String, port: Int, name: String, user: String, password: Config.Secret, poolSize: Int) {
  def jdbcUrl: String = s"jdbc:postgresql://$host:$port/$name"
}

object DbConfig {
  val config: Config[DbConfig] = deriveConfig[DbConfig].mapKey(toKebabCase).nested("db")

  val layer: ZLayer[Any, Config.Error, DbConfig] = ZLayer(ZIO.config(config))
}
