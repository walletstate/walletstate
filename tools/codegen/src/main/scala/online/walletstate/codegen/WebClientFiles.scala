package online.walletstate.codegen

import java.nio.file.{Files, Path, Paths}
import scala.jdk.CollectionConverters.*

// Generated client folders in web/.
object WebClientFiles {
  private def web: Path = Paths.get(sys.props.getOrElse("walletstate.web", "web"))

  def productionDir: Path = web.resolve("src/app/api/generated")
  def probeDir: Path      = web.resolve("src/testing/probe-client")

  private def existing(dir: Path): Map[String, String] =
    if (!Files.isDirectory(dir)) Map.empty
    else
      Files
        .list(dir)
        .iterator()
        .asScala
        .filter(_.toString.endsWith(".ts"))
        .map(p => p.getFileName.toString -> Files.readString(p))
        .toMap

  def check(dir: Path, files: Map[String, String]): Option[String] = {
    val current = existing(dir)
    val stale   = (files.keySet ++ current.keySet).toList.sorted.filter(f => files.get(f) != current.get(f))
    Option.when(stale.nonEmpty)(
      s"Generated web client in $dir is stale (${stale.mkString(", ")}); run `sbt updateContract` to regenerate"
    )
  }

  def write(dir: Path, files: Map[String, String]): Path = {
    Files.createDirectories(dir)
    existing(dir).keySet.diff(files.keySet).foreach(f => Files.delete(dir.resolve(f)))
    files.foreach { case (name, text) => Files.writeString(dir.resolve(name), text) }
    dir
  }
}
