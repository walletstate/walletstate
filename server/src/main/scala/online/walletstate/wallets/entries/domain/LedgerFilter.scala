package online.walletstate.wallets.entries.domain

import online.walletstate.common.values.TagFilter
import online.walletstate.wallets.api.*

/**
 * A filter ready to run: the period as instants and the folders expanded. A posting dimension is `None` when it is not set and `Some(empty)` when it
 * is set but nothing resolved, which matches nothing; `matchesNothing` is set when the filter can match no entry at all.
 */
final case class ResolvedLedgerFilter(
    search: Option[LedgerSearch],
    range: TimeRange,
    kinds: Option[Set[EntryKind]],
    accounts: Option[Set[AccountId]],
    categories: Option[Set[AccountId]],
    assets: Option[Set[AssetId]],
    subjects: Option[Set[SubjectId]],
    tags: List[TagFilter],
    amount: Option[AmountRange],
    matchesNothing: Boolean
)
