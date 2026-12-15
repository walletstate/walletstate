package online.walletstate.wallets.entries.service

import online.walletstate.common.context.WalletIO
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.values.Tags
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.{DraftProblem, EntryDraft, EntryDrafts, EntryId}
import online.walletstate.wallets.assets.service.WalletAssetsService
import online.walletstate.wallets.entries.domain.*
import zio.*

/** The ledger's side of the drafts port: the check of the entry write rules, and the write itself, each in a wallet transaction of its own. */
final case class EntryDraftsLive(quill: WalletStateQuill, accounts: AccountsService, walletAssets: WalletAssetsService, entries: EntriesService)
    extends EntryDrafts {

  def check(drafts: List[EntryDraft]): WalletIO[Nothing, List[List[DraftProblem]]] =
    quill.inWallet(
      for {
        found   <- accounts.accountsInTransaction(drafts.flatMap(_.postings.map(_.account)).distinct)
        enabled <- walletAssets.enabledInTransaction(drafts.flatMap(_.postings.map(_.asset)).distinct)
        byId = found.map(a => a.id -> a.ref).toMap
      } yield drafts.map { draft =>
        val pairs     = draft.postings.map(p => (p.account, p.asset)).distinct
        val unbalance = Ledger.imbalances(draft.postings.map(p => Posting(p.account, p.asset, p.amount, None, Tags.empty)))
        Ledger.referenceProblems(pairs, byId, enabled) ++ Option.when(unbalance.nonEmpty)(DraftProblem.Unbalanced(unbalance))
      }
    )

  def create(draft: EntryDraft): WalletIO[NonEmptyChunk[DraftProblem], EntryId] =
    entries
      .create(
        EntryData(
          draft.datetime,
          draft.description,
          Some(draft.kind),
          draft.tags,
          draft.postings.map(p => Posting(p.account, p.asset, p.amount, None, Tags.empty))
        )
      )
      .map(_.id)
      .catchAll(e =>
        EntryDraftsLive.problemOf(e).fold[IO[NonEmptyChunk[DraftProblem], Nothing]](
          ZIO.die(new IllegalStateException("A draft has no subjects, so no subject rule can refuse it"))
        )(ZIO.fail(_))
      )
}

object EntryDraftsLive {
  val layer = ZLayer.fromFunction(EntryDraftsLive.apply)

  private def problemOf(e: WriteErrors): Option[NonEmptyChunk[DraftProblem]] = {
    val problem = e match {
      case EntryAccountNotFound(a)      => Some(DraftProblem.AccountMissing(a))
      case EntryAssetNotEnabled(s)      => Some(DraftProblem.AssetNotEnabled(s))
      case EntryAssetNotSupported(a, s) => Some(DraftProblem.AssetNotSupported(a, s))
      case EntryAccountRetired(a)       => Some(DraftProblem.AccountRetired(a))
      case EntryUnbalanced(imbalances)  => Some(DraftProblem.Unbalanced(imbalances))
      case _: EntrySubjectNotFound      => None
      case _: EntrySubjectRetired       => None
    }
    problem.map(NonEmptyChunk.single)
  }
}
