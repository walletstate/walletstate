ThisBuild / scalaVersion := Dependencies.Versions.scala
ThisBuild / organization := "online.walletstate"
ThisBuild / licenses     := List("AGPL-3.0-only" -> url("https://www.gnu.org/licenses/agpl-3.0.html"))
// Docker tags reject "+", which sbt-dynver uses by default.
ThisBuild / dynverSeparator := "-"

ThisBuild / scalacOptions ++= Seq(
  "-no-indent",
  "-deprecation",
  "-feature",
  "-unchecked",
  "-Werror",
  "-Wunused:all",
  "-Wvalue-discard"
)

lazy val server = project
  .in(file("server"))
  .enablePlugins(JavaAppPackaging, DockerPlugin)
  .settings(dockerSettings)
  .settings(
    name := "server",
    libraryDependencies ++= Dependencies.server ++ Dependencies.tests,
    // Quill 4.8.6 (latest) encodes jsonb (`JsonbValue`) with zio-json 0.7.x; zio-http needs 1.x, which wins
    // at runtime. Allow it until Quill moves; the asset jsonb tests guard that the two still work together.
    libraryDependencySchemes += "dev.zio" %% "zio-json" % VersionScheme.Always,
    Compile / mainClass                   := Some("online.walletstate.Main"),
    // The server ships as an image, not a library: no scaladoc or sources jars.
    Compile / packageDoc / publishArtifact := false,
    Compile / packageSrc / publishArtifact := false,
    Compile / resourceGenerators += Def.task {
      val file = (Compile / resourceManaged).value / "walletstate-version.txt"
      IO.write(file, version.value)
      Seq(file)
    }.taskValue,
    testFrameworks += new TestFramework("zio.test.sbt.ZTestFramework"),
    Test / fork       := true,
    Test / run / fork := true,
    Test / javaOptions ++= Seq(
      "-Duser.timezone=UTC",
      s"-Dwalletstate.snapshots=${(Test / resourceDirectory).value}",
      s"-Dwalletstate.snapshots.out=${baseDirectory.value / "target" / "snapshots"}"
    )
  )

// Generates the web client from the server's endpoint declarations into web/src/app/api/generated/.
// A dev tool: it is not part of the server jar or image. Its tests use the server's probe endpoints.
lazy val codegen = project
  .in(file("tools/codegen"))
  .dependsOn(server % "compile->compile;test->test")
  .settings(
    name                                  := "codegen",
    publish / skip                        := true,
    libraryDependencySchemes += "dev.zio" %% "zio-json" % VersionScheme.Always,
    testFrameworks += new TestFramework("zio.test.sbt.ZTestFramework"),
    Compile / mainClass := Some("online.walletstate.codegen.GenerateWebClient"),
    run / fork          := true,
    Test / fork         := true,
    Test / run / fork   := true,
    codegenPaths        := Seq(s"-Dwalletstate.web=${(ThisBuild / baseDirectory).value / "web"}"),
    run / javaOptions ++= codegenPaths.value,
    Test / run / javaOptions ++= codegenPaths.value,
    Test / javaOptions ++= codegenPaths.value
  )

lazy val codegenPaths = settingKey[Seq[String]]("Location of the web app")

// Accepts a contract change: regenerates the production and probe web clients.
addCommandAlias(
  "updateContract",
  "codegen/run; codegen/Test/runMain online.walletstate.codegen.UpdateProbeClient"
)

import com.typesafe.sbt.packager.docker.{Cmd, DockerPermissionStrategy}

lazy val releaseImage = taskKey[Unit]("Publishes the multi-arch server image, only in the release job on a vX.Y.Z tag")

// Set only by the release workflow's publish job.
lazy val ReleaseEnv = "WALLETSTATE_RELEASE"
lazy val releasing  = sys.env.contains(ReleaseEnv)

lazy val readinessCheck =
  """bash -c 'exec 3<>/dev/tcp/127.0.0.1/8081 && printf "GET /health/ready HTTP/1.0\r\n\r\n" >&3 && head -1 <&3 | grep -q " 200 "'"""

lazy val dockerSettings = Seq(
  dockerBaseImage    := "eclipse-temurin:25-jre",
  dockerExposedPorts := Seq(8081),
  dockerEnvVars      := Map("LOG_FORMAT" -> "json"),
  dockerUpdateLatest := releasing && dynverGitDescribeOutput.value.exists(_.isCleanAfterTag),
  dockerLabels       := Map(
    "org.opencontainers.image.source"   -> "https://github.com/walletstate/walletstate",
    "org.opencontainers.image.licenses" -> "AGPL-3.0-only"
  ),
  Universal / mappings ++= {
    val converter = fileConverter.value
    val root      = (ThisBuild / baseDirectory).value
    Seq("LICENSE", "THIRD_PARTY_NOTICES.md").map(name => converter.toVirtualFile((root / name).toPath) -> name)
  },
  dockerPermissionStrategy := DockerPermissionStrategy.CopyChown,
  dockerBuildxPlatforms    := Seq("linux/amd64", "linux/arm64"),
  dockerCommands ++= Seq(
    Cmd("HEALTHCHECK", "--interval=10s", "--timeout=3s", "--start-period=30s", "--retries=3", "CMD", readinessCheck)
  ),
  Docker / packageName := "server",
  // The release job pushes the version and `latest`; every other build also gets the `local` tag compose runs.
  dockerAliases := {
    val release = releasing && dynverGitDescribeOutput.value.exists(_.isCleanAfterTag)
    if (release) dockerAliases.value else dockerAliases.value :+ dockerAlias.value.withTag(Some("local"))
  },
  Docker / dockerRepository := Some("ghcr.io/walletstate"),
  releaseImage              := Def.taskDyn {
    val log    = streams.value.log
    val tagged = dynverGitDescribeOutput.value.exists(_.isCleanAfterTag)
    if (releasing && tagged) Def.task((Docker / publish).value)
    else Def.task(log.info(s"${version.value}: not a release (needs a vX.Y.Z tag and $ReleaseEnv); nothing published"))
  }.value
)

lazy val root = project
  .in(file("."))
  .aggregate(server, codegen)
  .settings(publish / skip := true)
