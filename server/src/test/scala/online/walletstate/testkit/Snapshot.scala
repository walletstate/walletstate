package online.walletstate.testkit

import java.nio.file.{Files, Path, Paths}

// Committed snapshots of generated text. On a difference the actual text is written next to the build output.
object Snapshot {
  private def dir: Path = Paths.get(sys.props.getOrElse("walletstate.snapshots", "server/src/test/resources"))
  private def out: Path = Paths.get(sys.props.getOrElse("walletstate.snapshots.out", "server/target/snapshots"))

  def diff(expected: String, actual: String): Option[String] = {
    val e = expected.linesIterator.toVector
    val a = actual.linesIterator.toVector
    if (e == a) None
    else {
      val removed = e.diff(a).take(20).map("- " + _)
      val added   = a.diff(e).take(20).map("+ " + _)
      Some((removed ++ added).mkString("\n"))
    }
  }

  def check(name: String, actual: String): Option[String] = {
    val file  = dir.resolve(name)
    val diffs = if (Files.exists(file)) diff(Files.readString(file), actual) else Some(s"Snapshot $name is missing")
    diffs.map { d =>
      Files.createDirectories(out)
      val written = Files.writeString(out.resolve(name), actual)
      s"Snapshot $name is missing or differs; if the change is intended, accept it with `cp $written $file`:\n$d"
    }
  }
}
