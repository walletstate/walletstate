package online.walletstate.wallets.entries.db

import online.walletstate.wallets.api.LedgerSearch
import online.walletstate.common.ids.IdCompanion
import online.walletstate.common.values.{TagFilter, TagKey, TagValue}
import online.walletstate.wallets.entries.domain.*
import zio.json.*
import zio.json.ast.Json

import java.time.Instant
import online.walletstate.wallets.api.{Amount, EntryKind}

/**
 * A resolved ledger filter as the parameters of its typed predicates: every dimension has a `has…` flag and a value that is only read when the flag
 * is set, so the queries are the same whatever the filter sets. A set dimension with no values matches nothing. Ids are plain longs and kinds and
 * tags texts, lifted as Postgres arrays; a tag is the key alone or the JSON text of a `{"key": "value"}` object to be contained.
 */
final case class LedgerFilterSql(
    hasSearch: Boolean,
    search: String,
    hasFrom: Boolean,
    from: Instant,
    hasUntil: Boolean,
    until: Instant,
    hasKinds: Boolean,
    kinds: Seq[String],
    withOtherKind: Boolean,
    hasAccounts: Boolean,
    accounts: Seq[Long],
    hasCategories: Boolean,
    categories: Seq[Long],
    hasAssets: Boolean,
    assets: Seq[Long],
    hasSubjects: Boolean,
    subjects: Seq[Long],
    hasTags: Boolean,
    tagKeys: Seq[String],
    tagPairs: Seq[String],
    hasAmount: Boolean,
    hasMin: Boolean,
    amountMin: Amount,
    hasMax: Boolean,
    amountMax: Amount
)

object LedgerFilterSql {

  private[db] def pattern(text: String): String = "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"

  private def ids[T](set: Option[Set[T]])(using companion: IdCompanion[T]): Seq[Long] = set.toList.flatMap(_.toList.map(companion.toLong))

  private def pairJson(t: TagFilter, value: TagValue): String =
    Json.Obj(TagKey.value(t.key) -> Json.Str(TagValue.value(value))).toJson

  def of(f: ResolvedLedgerFilter): LedgerFilterSql = {
    val min = f.amount.flatMap(_.min).map(_.value)
    val max = f.amount.flatMap(_.max).map(_.value)
    LedgerFilterSql(
      hasSearch = f.search.isDefined,
      search = f.search.fold("")(s => pattern(LedgerSearch.value(s))),
      hasFrom = f.range.from.isDefined,
      from = f.range.from.getOrElse(Instant.EPOCH),
      hasUntil = f.range.until.isDefined,
      until = f.range.until.getOrElse(Instant.EPOCH),
      hasKinds = f.kinds.isDefined,
      kinds = f.kinds.toList.flatMap(_.toList.map(_.toString)),
      withOtherKind = f.kinds.exists(_.contains(EntryKind.Other)),
      hasAccounts = f.accounts.isDefined,
      accounts = ids(f.accounts),
      hasCategories = f.categories.isDefined,
      categories = ids(f.categories),
      hasAssets = f.assets.isDefined,
      assets = ids(f.assets),
      hasSubjects = f.subjects.isDefined,
      subjects = ids(f.subjects),
      hasTags = f.tags.nonEmpty,
      tagKeys = f.tags.collect { case TagFilter(k, None) => TagKey.value(k) },
      tagPairs = f.tags.collect { case t @ TagFilter(_, Some(v)) => pairJson(t, v) },
      hasAmount = min.isDefined || max.isDefined,
      hasMin = min.isDefined,
      amountMin = Amount.unchecked(min.getOrElse(BigDecimal(0))),
      hasMax = max.isDefined,
      amountMax = Amount.unchecked(max.getOrElse(BigDecimal(0)))
    )
  }
}
