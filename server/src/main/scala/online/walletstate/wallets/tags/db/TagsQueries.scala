package online.walletstate.wallets.tags.db

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.values.{TagKey, TagValue}
import online.walletstate.wallets.tags.domain.TagKind
import zio.*

import java.sql.SQLException

/** One pair of the scan with the number of entities carrying it. */
final case class TagCountRow(key: TagKey, value: TagValue, count: Long)

trait TagsQueries {
  val quill: WalletStateQuill
  import quill.*

  /** The pairs of the chosen kinds with their counts, by key then value in code point order; RLS confines the scan to the wallet. */
  protected def tagCounts(kinds: Set[TagKind]): IO[SQLException, List[TagCountRow]] =
    run(
      quote(
        sql"""SELECT s.key AS key, s.value AS value, count(*) AS count
              FROM (
                SELECT j.key, j.value FROM accounts a, jsonb_each_text(a.tags) j WHERE ${lift(kinds.contains(TagKind.Account))}::boolean
                UNION ALL
                SELECT j.key, j.value FROM subjects a, jsonb_each_text(a.tags) j WHERE ${lift(kinds.contains(TagKind.Subject))}::boolean
                UNION ALL
                SELECT j.key, j.value FROM entries a, jsonb_each_text(a.tags) j WHERE ${lift(kinds.contains(TagKind.Entry))}::boolean
                UNION ALL
                SELECT j.key, j.value FROM postings a, jsonb_each_text(a.tags) j WHERE ${lift(kinds.contains(TagKind.Posting))}::boolean
              ) s
              GROUP BY s.key, s.value
              ORDER BY s.key COLLATE "C", s.value COLLATE "C"""".as[Query[TagCountRow]]
      )
    )
}
