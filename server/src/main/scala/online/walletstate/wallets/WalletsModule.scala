package online.walletstate.wallets

import online.walletstate.auth.{AccessTokenResolver, AdminAccess, TokenService, WalletAccess}
import online.walletstate.common.WalletStateModule
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.common.ids.IdGenerator
import online.walletstate.icons.api.Icons
import online.walletstate.wallets.api.{
  EntryDrafts, GlobalAssets, GlobalBondTerms, GlobalDistributions, LedgerRefs, MarketPrices, Prices, TransferPairs
}
import online.walletstate.wallets.access.http.AccessTokensRoutes
import online.walletstate.wallets.access.service.AccessTokensServiceLive
import online.walletstate.wallets.accounts.http.AccountsRoutes
import online.walletstate.wallets.analytics.http.AnalyticsRoutes
import online.walletstate.wallets.analytics.service.AnalyticsServiceLive
import online.walletstate.wallets.accounts.service.AccountsServiceLive
import online.walletstate.wallets.assets.service.GlobalAssetsLive
import online.walletstate.wallets.assets.http.{AssetsRoutes, WalletAssetsRoutes}
import online.walletstate.wallets.assets.service.{AssetsServiceLive, WalletAssetsServiceLive}
import online.walletstate.wallets.bonds.http.BondTermsRoutes
import online.walletstate.wallets.bonds.service.{BondPaymentSource, BondTermsServiceLive, GlobalBondTermsLive}
import online.walletstate.wallets.deposits.http.DepositsRoutes
import online.walletstate.wallets.deposits.service.DepositsServiceLive
import online.walletstate.wallets.distributions.http.DistributionsRoutes
import online.walletstate.wallets.distributions.service.{DistributionPaymentSource, DistributionsServiceLive, GlobalDistributionsLive}
import online.walletstate.wallets.entries.http.EntriesRoutes
import online.walletstate.wallets.entries.service.{EntriesServiceLive, EntryDraftsLive}
import online.walletstate.wallets.folders.http.FoldersRoutes
import online.walletstate.wallets.folders.service.FoldersServiceLive
import online.walletstate.wallets.holdings.http.HoldingsRoutes
import online.walletstate.wallets.holdings.service.{HoldingsServiceLive, PaymentSources}
import online.walletstate.wallets.management.http.{InvitesRoutes, WalletsRoutes}
import online.walletstate.wallets.subjects.http.SubjectsRoutes
import online.walletstate.wallets.unsorted.http.UnsortedRoutes
import online.walletstate.wallets.unsorted.service.{TransferPairsLive, UnsortedServiceLive}
import online.walletstate.wallets.tags.http.TagsRoutes
import online.walletstate.wallets.tags.service.TagsServiceLive
import online.walletstate.wallets.subjects.service.SubjectsServiceLive
import online.walletstate.wallets.management.service.{DisplayAssetsLive, InvitesServiceLive, WalletEntry, WalletZonesLive, WalletsServiceLive}
import online.walletstate.wallets.prices.http.{PricesRoutes, ValuationRoutes}
import online.walletstate.wallets.prices.service.{
  ConversionServiceLive, MarketPricesLive, PivotAssets, PricesConfig, PricesServiceLive, ValuationServiceLive
}
import zio.*

final case class WalletsModule(
    management: WalletsRoutes,
    invites: InvitesRoutes,
    assets: AssetsRoutes,
    walletAssets: WalletAssetsRoutes,
    folders: FoldersRoutes,
    accounts: AccountsRoutes,
    subjects: SubjectsRoutes,
    entries: EntriesRoutes,
    unsorted: UnsortedRoutes,
    analytics: AnalyticsRoutes,
    prices: PricesRoutes,
    valuation: ValuationRoutes,
    deposits: DepositsRoutes,
    bonds: BondTermsRoutes,
    distributions: DistributionsRoutes,
    holdings: HoldingsRoutes,
    tags: TagsRoutes,
    accessTokens: AccessTokensRoutes
) extends WalletStateModule {
  val migrations: Option[String]      = Some(WalletsModule.Migrations)
  val routes: List[WalletStateRoutes] =
    List(
      management,
      invites,
      assets,
      walletAssets,
      folders,
      accounts,
      subjects,
      entries,
      unsorted,
      analytics,
      prices,
      valuation,
      deposits,
      bonds,
      distributions,
      holdings,
      tags,
      accessTokens
    )
}

object WalletsModule {
  val Migrations = "wallets"

  /** The module and its management service as the auth middleware's `WalletAccess` (membership check). */
  val layer
      : ZLayer[
        WalletStateQuill & IdGenerator & TokenService & Icons & AdminAccess,
        Config.Error,
        WalletsModule & WalletAccess & GlobalAssets & GlobalBondTerms & GlobalDistributions & MarketPrices & Prices & LedgerRefs & EntryDrafts &
          TransferPairs & AccessTokenResolver
      ] =
    (FoldersServiceLive.layer ++ DisplayAssetsLive.layer ++ WalletZonesLive.layer) >+> WalletAssetsServiceLive.layer >+> AssetsServiceLive.layer >+>
      AccountsServiceLive.layer >+> SubjectsServiceLive.layer >+> EntriesServiceLive.layer >+> UnsortedServiceLive.layer >+>
      EntryDraftsLive.layer >+> TransferPairsLive.layer >+> LedgerRefsLive.layer >+>
      WalletEntry.layer >+> WalletsServiceLive.layer >+> InvitesServiceLive.layer >+>
      PricesConfig.layer >+> PivotAssets.layer >+> ConversionServiceLive.layer >+> DepositsServiceLive.layer >+> AnalyticsServiceLive.layer >+>
      PricesServiceLive.layer >+>
      MarketPricesLive.layer >+>
      ValuationServiceLive.layer >+> BondTermsServiceLive.layer >+> BondPaymentSource.layer >+>
      DistributionsServiceLive.layer >+>
      ZLayer.fromFunction((quill: WalletStateQuill, bonds: BondPaymentSource) =>
        PaymentSources(bonds :: DistributionPaymentSource.all(quill))
      ) >+> HoldingsServiceLive.layer >+> TagsServiceLive.layer >>>
      ZLayer.fromZIOEnvironment(
        for {
          quill         <- ZIO.service[WalletStateQuill]
          ids           <- ZIO.service[IdGenerator]
          wallets       <- ZIO.service[WalletsServiceLive]
          invites       <- ZIO.service[InvitesServiceLive]
          assets        <- ZIO.service[AssetsServiceLive]
          walletAssets  <- ZIO.service[WalletAssetsServiceLive]
          folders       <- ZIO.service[FoldersServiceLive]
          accounts      <- ZIO.service[AccountsServiceLive]
          subjects      <- ZIO.service[SubjectsServiceLive]
          entries       <- ZIO.service[EntriesServiceLive]
          unsorted      <- ZIO.service[UnsortedServiceLive]
          analytics     <- ZIO.service[AnalyticsServiceLive]
          prices        <- ZIO.service[PricesServiceLive]
          market        <- ZIO.service[MarketPricesLive]
          conversion    <- ZIO.service[ConversionServiceLive]
          valuation     <- ZIO.service[ValuationServiceLive]
          deposits      <- ZIO.service[DepositsServiceLive]
          bonds         <- ZIO.service[BondTermsServiceLive]
          distributions <- ZIO.service[DistributionsServiceLive]
          holdings      <- ZIO.service[HoldingsServiceLive]
          tags          <- ZIO.service[TagsServiceLive]
          refs          <- ZIO.service[LedgerRefsLive]
          drafts        <- ZIO.service[EntryDraftsLive]
          transfers     <- ZIO.service[TransferPairsLive]
          admins        <- ZIO.service[AdminAccess]
          accessTokens        = AccessTokensServiceLive(quill, ids, wallets, wallets, admins)
          global              = GlobalAssetsLive(assets)
          globalBonds         = GlobalBondTermsLive(quill, assets)
          globalDistributions = GlobalDistributionsLive(quill, assets)
        } yield ZEnvironment[WalletsModule, WalletAccess, GlobalAssets, MarketPrices, Prices](
          WalletsModule(
            WalletsRoutes(wallets),
            InvitesRoutes(invites),
            AssetsRoutes(assets),
            WalletAssetsRoutes(walletAssets),
            FoldersRoutes(folders),
            AccountsRoutes(accounts),
            SubjectsRoutes(subjects),
            EntriesRoutes(entries),
            UnsortedRoutes(unsorted),
            AnalyticsRoutes(analytics),
            PricesRoutes(prices),
            ValuationRoutes(valuation),
            DepositsRoutes(deposits),
            BondTermsRoutes(bonds),
            DistributionsRoutes(distributions),
            HoldingsRoutes(holdings),
            TagsRoutes(tags),
            AccessTokensRoutes(accessTokens)
          ),
          wallets,
          global,
          market,
          conversion
        ) ++ ZEnvironment[GlobalBondTerms, GlobalDistributions](globalBonds, globalDistributions) ++
          ZEnvironment[LedgerRefs, EntryDrafts, TransferPairs](refs, drafts, transfers) ++
          ZEnvironment[AccessTokenResolver](accessTokens)
      )
}
