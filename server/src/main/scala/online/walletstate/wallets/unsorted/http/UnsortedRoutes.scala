package online.walletstate.wallets.unsorted.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.entries.domain.EntryView
import online.walletstate.wallets.unsorted.domain.{MergeView, PairView}
import online.walletstate.wallets.unsorted.service.UnsortedService
import zio.http.*

final case class UnsortedRoutes(unsorted: UnsortedService) extends WalletStateRoutes, UnsortedEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listUnsorted.implement { query =>
      for {
        request <- UnsortedValidation.queue.validate(query)
        page    <- unsorted.queue(request.page)
      } yield page.map(EntryView.of)
    },
    getUnsortedSummary.implement(_ => unsorted.summary),
    listUnsortedPairs.implement(_ => unsorted.pairs.map(_.map(PairView.of))),
    createUnsortedMerge.implement { body =>
      for {
        pair   <- UnsortedValidation.merge.validate(body)
        merged <- unsorted.merge(pair)
      } yield EntryView.of(merged)
    },
    listUnsortedMerges.implement { query =>
      for {
        request <- UnsortedValidation.merges.validate(query)
        page    <- unsorted.merges(request.of, request.page)
      } yield page.map(MergeView.of)
    },
    undoUnsortedMerge.implement { (entry, body) =>
      for {
        version <- UnsortedValidation.undo.validate(body)
        undone  <- unsorted.undo(entry, version)
      } yield PairView.of(undone)
    },
    dismissUnsortedPair.implement(body => unsorted.dismiss(body.outgoing, body.incoming))
  )
}
