package online.walletstate.imports

import online.walletstate.common.WalletStateModule
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.common.ids.IdGenerator
import online.walletstate.imports.http.ImportsRoutes
import online.walletstate.imports.service.{IngestServiceLive, LookupsServiceLive, MappersServiceLive, SourcesServiceLive}
import online.walletstate.wallets.api.{EntryDrafts, LedgerRefs, TransferPairs}
import zio.*

final case class ImportsModule(http: ImportsRoutes) extends WalletStateModule {
  val migrations: Option[String]      = Some(ImportsModule.Migrations)
  val routes: List[WalletStateRoutes] = List(http)
}

object ImportsModule {
  val Migrations = "imports"

  val layer: ZLayer[WalletStateQuill & IdGenerator & LedgerRefs & EntryDrafts & TransferPairs, Nothing, ImportsModule] =
    ZLayer.makeSome[WalletStateQuill & IdGenerator & LedgerRefs & EntryDrafts & TransferPairs, ImportsModule](
      LookupsServiceLive.layer,
      MappersServiceLive.layer,
      SourcesServiceLive.layer,
      IngestServiceLive.layer,
      ZLayer.fromFunction(ImportsRoutes.apply),
      ZLayer.fromFunction(ImportsModule.apply)
    )
}
