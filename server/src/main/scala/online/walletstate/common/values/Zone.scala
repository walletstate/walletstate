package online.walletstate.common.values

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.{Constraint, Rule}
import zio.prelude.Validation

import java.time.ZoneId
import scala.io.Source

/** A supported time zone: a canonical IANA zone from the bundled `zones/zones.txt` (`Europe/Kyiv`, `Etc/UTC`). */
opaque type Zone = String

object Zone
    extends ValueCompanion[String, Zone](new Constraint[String, String] {
      private val Format    = Rule.Pattern("zone")
      val rules: List[Rule] = List(Rule.Required, Format)

      def validate(raw: String): Validation[Rule, String] = {
        val value = raw.trim
        if (value.isEmpty) Validation.fail(Rule.Required)
        else if (!ZoneData.supported.contains(value)) Validation.fail(Format)
        else Validation.succeed(value)
      }
    }) {
  given Example[Zone] = Example.of("Europe/Kyiv")

  /** The supported zones, sorted by id. */
  def all: List[Zone] = ZoneData.sorted

  /** Old names and links of the IANA database mapped to the supported zone they point to. */
  def links: Map[String, Zone] = ZoneData.links

  extension (zone: Zone) def zoneId: ZoneId = ZoneId.of(zone)
}

private object ZoneData {
  private def lines(resource: String): List[String] = {
    val source = Source.fromResource(resource)
    try source.getLines().map(_.trim).filter(_.nonEmpty).toList
    finally source.close()
  }

  val sorted: List[String]       = lines("zones/zones.txt").sorted
  val supported: Set[String]     = sorted.toSet
  val links: Map[String, String] = lines("zones/links.txt").map { line =>
    val Array(old, target) = line.split(' ')
    old -> target
  }.toMap
}
