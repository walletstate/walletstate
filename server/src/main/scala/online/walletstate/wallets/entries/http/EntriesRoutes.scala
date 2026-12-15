package online.walletstate.wallets.entries.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.entries.service.EntriesService
import zio.http.*

final case class EntriesRoutes(entries: EntriesService) extends WalletStateRoutes, EntriesEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listEntries.implement { (page, filter) =>
      for {
        filter <- EntriesValidation.list.validate(EntriesQuery(page, filter))
        result <- entries.list(filter.filter, filter.page)
      } yield result.map(EntryView.of)
    },
    getEntry.implement(id => entries.get(id).map(EntryView.of)),
    createEntry.implement { body =>
      for {
        data  <- EntriesValidation.create.validate(body)
        entry <- entries.create(data)
      } yield EntryView.of(entry)
    },
    updateEntry.implement { (id, body) =>
      for {
        edit  <- EntriesValidation.update.validate(body)
        entry <- entries.update(id, edit._1, edit._2)
      } yield EntryView.of(entry)
    },
    deleteEntry.implement((id, version) => entries.delete(id, version)),
    createSimpleEntry.implement { body =>
      for {
        data  <- EntriesValidation.createSimple.validate(body)
        entry <- entries.createSimple(data)
      } yield EntryView.of(entry)
    },
    updateSimpleEntry.implement { (id, body) =>
      for {
        edit  <- EntriesValidation.updateSimple.validate(body)
        entry <- entries.updateSimple(id, edit._1, edit._2)
      } yield EntryView.of(entry)
    },
    listEntryVersions.implement(id => entries.versions(id).map(_.map(EntryVersionView.of))),
    listBalances.implement { query =>
      for {
        filter   <- EntriesValidation.balances.validate(query)
        balances <- entries.balances(filter.at, filter.account)
      } yield balances
    },
    listAccountPostings.implement { (account, page, filter) =>
      for {
        filter <- EntriesValidation.register.validate(RegisterQuery(page, filter))
        page   <- entries.register(account, filter.filter, filter.page)
      } yield page.map(RegisterRowView.of)
    }
  )
}
