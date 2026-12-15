package online.walletstate.imports.domain

import online.walletstate.common.ids.WalletId
import zio.schema.annotation.{caseName, discriminatorName}
import zio.schema.{DeriveSchema, Schema}

import java.util.Locale

/** What a lookup entry matches, discriminated by `kind`. */
@discriminatorName("kind")
sealed trait Matcher

object Matcher {

  /** A value equal to `text` after trimming both, ignoring case. */
  @caseName("Exact") final case class ExactMatch(text: MatchText) extends Matcher

  /** A value containing `text`, ignoring case. */
  @caseName("Keyword") final case class KeywordMatch(text: MatchText) extends Matcher

  /** A value that reads as a number within `from` and `to`, both included. */
  @caseName("Range") final case class RangeMatch(from: RangeBound, to: RangeBound) extends Matcher

  given Schema[Matcher] = DeriveSchema.gen[Matcher]
}

final case class LookupEntry(`match`: Matcher, target: TargetId)

object LookupEntry {
  given Schema[LookupEntry] = DeriveSchema.gen[LookupEntry]
}

/** `walletId` is internal and never leaves the server. */
final case class Lookup(
    id: LookupId,
    walletId: WalletId,
    name: LookupName,
    target: LookupTarget,
    defaultId: Option[TargetId],
    entries: List[LookupEntry]
) {

  /** The target of the first entry that matches the first value that has a match, else the default. */
  def resolve(values: List[Option[String]]): Option[TargetId] = Lookup.resolve(entries, defaultId, values)
}

object Lookup {
  val MaxEntries: Int = 500
  val MaxLookups: Int = 100

  private val Decimal = "^[+-]?[0-9]+(\\.[0-9]+)?$".r

  private def lower(s: String): String = s.toLowerCase(Locale.ROOT)

  def matches(matcher: Matcher, value: String): Boolean = matcher match {
    case Matcher.ExactMatch(text)     => lower(value) == lower(MatchText.value(text))
    case Matcher.KeywordMatch(text)   => lower(value).contains(lower(MatchText.value(text)))
    case Matcher.RangeMatch(from, to) =>
      Decimal.matches(value) && {
        val number = BigDecimal(value)
        number >= RangeBound.value(from) && number <= RangeBound.value(to)
      }
  }

  /**
   * Every entry is tried against the first value, then against the next; the default only after the last value. Values are trimmed; an empty or
   * absent value matches nothing.
   */
  def resolve(entries: List[LookupEntry], default: Option[TargetId], values: List[Option[String]]): Option[TargetId] = {
    val texts = values.flatMap(_.map(_.trim).filter(_.nonEmpty))
    texts.iterator.flatMap(text => entries.find(e => matches(e.`match`, text)).map(_.target)).nextOption().orElse(default)
  }
}

final case class LookupView(id: LookupId, name: LookupName, target: LookupTarget, entries: List[LookupEntry], default: Option[TargetId])

object LookupView {
  def of(l: Lookup): LookupView = LookupView(l.id, l.name, l.target, l.entries, l.defaultId)

  given Schema[LookupView] = DeriveSchema.gen[LookupView]
}

/** A create body that passed validation. */
final case class NewLookup(name: LookupName, target: LookupTarget, entries: List[LookupEntry], default: Option[TargetId])

/** An update body that passed validation; the target is fixed at creation. */
final case class LookupEdit(name: LookupName, entries: List[LookupEntry], default: Option[TargetId])
