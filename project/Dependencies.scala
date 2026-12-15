import sbt.*

object Dependencies {

  object Versions {
    val scala = "3.9.0"

    val zio        = "2.1.27"
    val zioHttp    = "3.11.6"
    val zioSchema  = "1.9.2"
    val zioJson    = "1.1.3"
    val zioConfig  = "4.1.2"
    val zioLogging = "2.5.5"
    val zioPrelude = "1.0.0-RC49"

    val quill      = "4.8.6"
    val hikari     = "7.1.0"
    val postgresql = "42.7.15"
    val flyway     = "13.13.0"

    val jwt     = "12.0.0"
    val argon2  = "2.12"
    val logback = "1.6.8"

    val testcontainers = "2.0.5"
    val archunit       = "1.5.1"
  }

  import Versions.*

  private val zioCore = Seq(
    "dev.zio" %% "zio"                   % zio,
    "dev.zio" %% "zio-http"              % zioHttp,
    "dev.zio" %% "zio-schema"            % zioSchema,
    "dev.zio" %% "zio-schema-derivation" % zioSchema,
    "dev.zio" %% "zio-schema-json"       % zioSchema,
    "dev.zio" %% "zio-json"              % zioJson,
    "dev.zio" %% "zio-prelude"           % zioPrelude
  )

  private val config = Seq(
    "dev.zio" %% "zio-config"          % zioConfig,
    "dev.zio" %% "zio-config-magnolia" % zioConfig,
    "dev.zio" %% "zio-config-typesafe" % zioConfig
  )

  private val logging = Seq(
    "dev.zio"       %% "zio-logging"        % zioLogging,
    "dev.zio"       %% "zio-logging-slf4j2" % zioLogging,
    "ch.qos.logback" % "logback-classic"    % logback
  )

  private val db = Seq(
    "io.getquill"   %% "quill-jdbc-zio"             % quill,
    "com.zaxxer"     % "HikariCP"                   % hikari,
    "org.postgresql" % "postgresql"                 % postgresql,
    "org.flywaydb"   % "flyway-core"                % flyway,
    "org.flywaydb"   % "flyway-database-postgresql" % flyway
  )

  private val auth = Seq(
    "com.github.jwt-scala" %% "jwt-core"   % jwt,
    "de.mkammerer"          % "argon2-jvm" % argon2
  )

  val server: Seq[ModuleID] = zioCore ++ config ++ logging ++ db ++ auth

  val tests: Seq[ModuleID] = Seq(
    "dev.zio"             %% "zio-test"                  % zio,
    "dev.zio"             %% "zio-test-sbt"              % zio,
    "dev.zio"             %% "zio-test-magnolia"         % zio,
    "dev.zio"             %% "zio-http-testkit"          % zioHttp,
    "org.testcontainers"   % "testcontainers"            % testcontainers,
    "org.testcontainers"   % "testcontainers-postgresql" % testcontainers,
    "com.tngtech.archunit" % "archunit"                  % archunit
  ).map(_ % Test)
}
