package online.walletstate.common.config

import com.typesafe.config.{ConfigFactory, ConfigResolveOptions}
import zio.*
import zio.config.typesafe.TypesafeConfigProvider

import scala.jdk.CollectionConverters.*

object ConfigSource {

  def provider: ConfigProvider =
    TypesafeConfigProvider.fromTypesafeConfig(ConfigFactory.parseResources("application.conf").resolve())

  def providerFor(env: Map[String, String]): ConfigProvider = {
    val resolved = ConfigFactory
      .parseMap(env.asJava)
      .withFallback(ConfigFactory.parseResources("application.conf"))
      .resolve(ConfigResolveOptions.noSystem())
    TypesafeConfigProvider.fromTypesafeConfig(resolved)
  }

  def describe(error: Config.Error): String =
    error match {
      case Config.Error.MissingData(path, _)       => s"Missing required setting: ${path.mkString(".")}"
      case Config.Error.InvalidData(path, message) => s"Invalid setting ${path.mkString(".")}: $message"
      case other                                   => s"Invalid configuration: ${other.getMessage}"
    }
}
