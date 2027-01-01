package online.walletstate.testkit

import online.walletstate.WalletStateServer
import online.walletstate.system.{HealthCheck, SystemModule, SystemRoutes}
import online.walletstate.common.http.HttpConfig
import online.walletstate.admin.AdminModule
import online.walletstate.admin.http.{
  AdminBondsRoutes, AdminDistributionsRoutes, AdminIconsRoutes, AdminPriceJobsRoutes, AdminPricesRoutes, AdminUsersRoutes, GlobalAssetsRoutes
}
import online.walletstate.icons.IconsModule
import online.walletstate.marketdata.MarketDataModule
import online.walletstate.marketdata.service.MarketDataConfig
import online.walletstate.mcp.McpModule
import online.walletstate.icons.http.IconsRoutes
import online.walletstate.dashboards.DashboardsModule
import online.walletstate.dashboards.http.DashboardsRoutes
import online.walletstate.dashboards.service.DashboardsServiceLive
import online.walletstate.imports.ImportsModule
import online.walletstate.imports.http.ImportsRoutes
import online.walletstate.imports.service.{IngestServiceLive, LookupsServiceLive, MappersServiceLive, SourcesServiceLive}
import online.walletstate.icons.service.{GlobalIconsLive, IconsServiceLive}
import online.walletstate.auth.*
import online.walletstate.common.db.{Migrations, WalletStateQuill}
import online.walletstate.common.ids.IdGenerator
import online.walletstate.users.UsersModule
import online.walletstate.users.http.UsersRoutes
import online.walletstate.users.service.{AdminBootstrap, BootstrapAdmin, PasswordHasher, UserAdministrationLive, UsersConfig, UsersServiceLive}
import online.walletstate.wallets.{LedgerRefsLive, WalletsModule}
import online.walletstate.wallets.api.{EntryDrafts, LedgerRefs, TransferPairs}
import online.walletstate.wallets.assets.service.GlobalAssetsLive
import online.walletstate.wallets.access.http.AccessTokensRoutes
import online.walletstate.wallets.access.service.AccessTokensServiceLive
import online.walletstate.wallets.accounts.http.AccountsRoutes
import online.walletstate.wallets.analytics.http.AnalyticsRoutes
import online.walletstate.wallets.analytics.service.AnalyticsServiceLive
import online.walletstate.wallets.accounts.service.AccountsServiceLive
import online.walletstate.wallets.assets.http.{AssetsRoutes, WalletAssetsRoutes}
import online.walletstate.wallets.assets.service.{AssetsServiceLive, WalletAssetsServiceLive}
import online.walletstate.wallets.bonds.http.BondTermsRoutes
import online.walletstate.wallets.distributions.http.DistributionsRoutes
import online.walletstate.wallets.distributions.service.{DistributionPaymentSource, DistributionsServiceLive, GlobalDistributionsLive}
import online.walletstate.wallets.bonds.service.{BondPaymentSource, BondTermsServiceLive, GlobalBondTermsLive}
import online.walletstate.wallets.deposits.http.DepositsRoutes
import online.walletstate.wallets.deposits.service.DepositsServiceLive
import online.walletstate.wallets.entries.http.EntriesRoutes
import online.walletstate.wallets.entries.service.{EntriesService, EntriesServiceLive, EntryDraftsLive}
import online.walletstate.wallets.folders.http.FoldersRoutes
import online.walletstate.wallets.folders.service.FoldersServiceLive
import online.walletstate.wallets.holdings.http.HoldingsRoutes
import online.walletstate.wallets.holdings.service.{HoldingsServiceLive, PaymentSources}
import online.walletstate.wallets.management.http.{InvitesRoutes, WalletsRoutes}
import online.walletstate.wallets.management.service.{DisplayAssetsLive, InvitesServiceLive, WalletEntry, WalletZonesLive, WalletsServiceLive}
import online.walletstate.wallets.subjects.http.SubjectsRoutes
import online.walletstate.wallets.unsorted.http.UnsortedRoutes
import online.walletstate.wallets.unsorted.service.{TransferPairsLive, UnsortedService, UnsortedServiceLive}
import online.walletstate.wallets.tags.http.TagsRoutes
import online.walletstate.wallets.tags.service.TagsServiceLive
import online.walletstate.wallets.subjects.service.SubjectsServiceLive
import online.walletstate.wallets.prices.http.{PricesRoutes, ValuationRoutes}
import online.walletstate.wallets.prices.service.{
  ConversionServiceLive, MarketPricesLive, PivotAssets, PricesConfig, PricesServiceLive, ValuationServiceLive
}
import zio.*
import zio.http.*
import zio.json.ast.Json

import javax.sql.DataSource

/** The real users and wallets modules over Testcontainers Postgres, with a cheap argon2 cost. */
object TestApp {

  /** Test clock start: Snowflake ids need a time after their 2026 epoch. */
  val Now: java.time.Instant = java.time.Instant.parse("2026-11-23T10:00:00Z")
  val authConfig: AuthConfig = AuthConfig(Config.Secret("test-secret"), 8.hours, 30.days)

  def usersConfig(registrationEnabled: Boolean, bootstrapAdmin: Option[BootstrapAdmin] = None): UsersConfig =
    UsersConfig(registrationEnabled, 1024, 1, 1, bootstrapAdmin)

  type Env = DataSource & WalletStateQuill & IdGenerator

  /**
   * Market data with its scheduler off and every source at a closed port: a run that reaches one fails at once; tests that need a source change the
   * urls.
   */
  val marketDataConfig: MarketDataConfig = MarketDataConfig(
    schedulerEnabled = false,
    zone = java.time.ZoneId.of("Europe/Kyiv"),
    dailyAt = java.time.LocalTime.of(3, 0),
    nbuUrl = "http://127.0.0.1:1",
    coinGeckoUrl = "http://127.0.0.1:1",
    inzhurUrl = "http://127.0.0.1:1",
    coinGeckoKey = None
  )

  // One HTTP client shared by the suites that run together. Its Netty threads are not daemons and keep the test JVM alive, so it is closed when the
  // last suite that leased it (through `TestPostgres.layer`) ends; a suite that starts later gets a new one.
  private val clientLock                                 = new Object
  private var leases                                     = 0
  private var current: Option[(Client, Scope.Closeable)] = None

  def httpClient: Client = clientLock.synchronized {
    current.map(_._1).getOrElse {
      val (scope, client) = Unsafe.unsafe { implicit u =>
        Runtime.default.unsafe
          .run(Scope.make.flatMap(scope => scope.extend[Any](Client.default.build.map(_.get[Client])).map(scope -> _)))
          .getOrThrowFiberFailure()
      }
      current = Some(client -> scope)
      client
    }
  }

  /** Takes a lease on the shared client: it stays open until every lease is released. */
  val leaseClient: UIO[Unit] = ZIO.succeed(clientLock.synchronized { leases += 1 })

  /** Releases a lease; the last one closes the client. */
  val releaseClient: UIO[Unit] = ZIO.succeed(clientLock.synchronized {
    leases -= 1
    if (leases == 0) {
      current.foreach((_, scope) => Unsafe.unsafe(implicit u => Runtime.default.unsafe.run(scope.close(Exit.unit)).getOrThrowFiberFailure()))
      current = None
    }
  })

  val clientLease: ZIO[Scope, Nothing, Unit] = ZIO.acquireRelease(leaseClient)(_ => releaseClient)

  def routes(registrationEnabled: Boolean = true): URIO[Env, Routes[Any, Response]] =
    server(registrationEnabled).map(_.app)

  /** `transfers` wraps the port the ingest merges through, for tests that make it fail or watch it. */
  def server(
      registrationEnabled: Boolean = true,
      bootstrapAdmin: Option[BootstrapAdmin] = None,
      transfers: TransferPairs => TransferPairs = identity,
      marketData: MarketDataConfig = marketDataConfig,
      marketScope: Scope = Scope.global
  ): URIO[Env, WalletStateServer] =
    for {
      ds     <- ZIO.service[DataSource]
      quill  <- ZIO.service[WalletStateQuill]
      ids    <- ZIO.service[IdGenerator]
      hasher <- PasswordHasher.make(usersConfig(registrationEnabled))
      done   <- Ref.make(true)
      found  <- Ref.make(Option.empty[List[online.walletstate.wallets.api.AssetId]])
      tokens        = TokenService.Live(authConfig)
      userAdmin     = UserAdministrationLive(quill, hasher)
      users         = UsersServiceLive(quill, ids, hasher, tokens, usersConfig(registrationEnabled), authConfig)
      folders       = FoldersServiceLive(quill, ids)
      displayAssets = DisplayAssetsLive(quill)
      zones         = WalletZonesLive(quill)
      icons         = IconsServiceLive(quill)
      walletAssets  = WalletAssetsServiceLive(quill, folders, displayAssets, icons)
      assets        = AssetsServiceLive(quill, ids, walletAssets, icons)
      accounts      = AccountsServiceLive(quill, ids, folders, walletAssets, icons)
      subjects      = SubjectsServiceLive(quill, ids, folders, walletAssets, accounts, icons, zones)
      entries       = EntriesServiceLive(quill, ids, accounts, walletAssets, subjects, folders, zones)
      unsorted      = UnsortedServiceLive(quill, accounts, entries)
      wallets       = WalletsServiceLive(quill, ids, WalletEntry(tokens), accounts, walletAssets, displayAssets)
      accessTokens  = AccessTokensServiceLive(quill, ids, wallets, wallets, users)
      invites       = InvitesServiceLive(quill, ids, WalletEntry(tokens))
      pivot         = PivotAssets(PricesConfig(List("USD", "UAH")), assets, found)
      conversion    = ConversionServiceLive(quill, assets, accounts, pivot)
      prices        = PricesServiceLive(quill, ids, assets, walletAssets, accounts, zones, displayAssets, pivot)
      market        = MarketPricesLive(quill, ids, assets)
      valuation     = ValuationServiceLive(displayAssets, accounts, entries, assets, conversion)
      deposits      = DepositsServiceLive(quill, subjects, accounts, walletAssets, assets, entries, zones)
      bondTerms     = BondTermsServiceLive(quill, assets)
      distributions = DistributionsServiceLive(quill, assets)
      holdings      = HoldingsServiceLive(
        quill,
        subjects,
        accounts,
        walletAssets,
        assets,
        entries,
        PaymentSources(BondPaymentSource(quill) :: DistributionPaymentSource.all(quill)),
        zones
      )
      ledgerRefs    = LedgerRefsLive(quill, accounts, walletAssets, zones)
      entryDrafts   = EntryDraftsLive(quill, accounts, walletAssets, entries)
      transferPairs = transfers(TransferPairsLive(unsorted))
      migrations    = Migrations(ds, done)
      globalAssets  = GlobalAssetsLive(assets)
      globalBonds   = GlobalBondTermsLive(quill, assets)
      sources <- MarketDataModule.jobs(marketData, httpClient, globalBonds, spacing = Map.empty, pauses = List.fill(3)(Duration.Zero))
      marketDataModule = MarketDataModule.make(marketData, quill, ids, globalAssets, market, sources, marketScope)
    } yield WalletStateServer(
      HttpConfig(0),
      migrations,
      AuthMiddleware(tokens, wallets, users, users),
      SystemModule(SystemRoutes(HealthCheck(ds, migrations))),
      UsersModule(UsersRoutes(users), AdminBootstrap(quill, ids, usersConfig(registrationEnabled, bootstrapAdmin))),
      IconsModule(IconsRoutes(icons)),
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
        AnalyticsRoutes(AnalyticsServiceLive(quill, entries, zones, conversion, displayAssets, assets, accounts, folders, deposits)),
        PricesRoutes(prices),
        ValuationRoutes(valuation),
        DepositsRoutes(deposits),
        BondTermsRoutes(bondTerms),
        DistributionsRoutes(distributions),
        HoldingsRoutes(holdings),
        TagsRoutes(TagsServiceLive(quill)),
        AccessTokensRoutes(accessTokens)
      ),
      ImportsModule(
        ImportsRoutes(
          LookupsServiceLive(quill, ids, ledgerRefs),
          MappersServiceLive(quill, ids, ledgerRefs, entryDrafts),
          SourcesServiceLive(quill, ids),
          IngestServiceLive(quill, ids, ledgerRefs, entryDrafts, transferPairs)
        )
      ),
      DashboardsModule(DashboardsRoutes(DashboardsServiceLive(quill, ids))),
      marketDataModule,
      AdminModule(
        GlobalAssetsRoutes(globalAssets),
        AdminPricesRoutes(market),
        AdminIconsRoutes(GlobalIconsLive(icons)),
        AdminBondsRoutes(globalBonds),
        AdminDistributionsRoutes(GlobalDistributionsLive(quill, assets)),
        AdminUsersRoutes(userAdmin),
        AdminPriceJobsRoutes(marketDataModule.jobs)
      ),
      McpModule(accessTokens, tokens)
    )

  /** The wallet reads and the draft check other modules use. */
  def ledger: URIO[Env, (LedgerRefs, EntryDrafts)] =
    for {
      quill <- ZIO.service[WalletStateQuill]
      ids   <- ZIO.service[IdGenerator]
      folders      = FoldersServiceLive(quill, ids)
      icons        = IconsServiceLive(quill)
      zones        = WalletZonesLive(quill)
      walletAssets = WalletAssetsServiceLive(quill, folders, DisplayAssetsLive(quill), icons)
      accounts     = AccountsServiceLive(quill, ids, folders, walletAssets, icons)
      subjects     = SubjectsServiceLive(quill, ids, folders, walletAssets, accounts, icons, zones)
      entries      = EntriesServiceLive(quill, ids, accounts, walletAssets, subjects, folders, zones)
    } yield (LedgerRefsLive(quill, accounts, walletAssets, zones), EntryDraftsLive(quill, accounts, walletAssets, entries))

  /** The ledger services the unsorted queue is built on, and the port the ingest merges through. */
  def unsortedServices: URIO[Env, (EntriesService, UnsortedService, TransferPairs)] =
    for {
      quill <- ZIO.service[WalletStateQuill]
      ids   <- ZIO.service[IdGenerator]
      folders      = FoldersServiceLive(quill, ids)
      icons        = IconsServiceLive(quill)
      zones        = WalletZonesLive(quill)
      walletAssets = WalletAssetsServiceLive(quill, folders, DisplayAssetsLive(quill), icons)
      accounts     = AccountsServiceLive(quill, ids, folders, walletAssets, icons)
      subjects     = SubjectsServiceLive(quill, ids, folders, walletAssets, accounts, icons, zones)
      entries      = EntriesServiceLive(quill, ids, accounts, walletAssets, subjects, folders, zones)
      unsorted     = UnsortedServiceLive(quill, accounts, entries)
    } yield (entries, unsorted, TransferPairsLive(unsorted))

  /** The conversion service with the given ISO codes as its pivot currencies. */
  def conversion(pivots: List[String]): URIO[Env, online.walletstate.wallets.api.Prices] =
    for {
      quill <- ZIO.service[WalletStateQuill]
      ids   <- ZIO.service[IdGenerator]
      found <- Ref.make(Option.empty[List[online.walletstate.wallets.api.AssetId]])
      folders      = FoldersServiceLive(quill, ids)
      icons        = IconsServiceLive(quill)
      walletAssets = WalletAssetsServiceLive(quill, folders, DisplayAssetsLive(quill), icons)
      assets       = AssetsServiceLive(quill, ids, walletAssets, icons)
      accounts     = AccountsServiceLive(quill, ids, folders, walletAssets, icons)
    } yield ConversionServiceLive(quill, assets, accounts, PivotAssets(PricesConfig(pivots), assets, found))

  /** The market price API other modules use. */
  def marketPrices: URIO[Env, online.walletstate.wallets.api.MarketPrices] =
    for {
      quill <- ZIO.service[WalletStateQuill]
      ids   <- ZIO.service[IdGenerator]
      icons  = IconsServiceLive(quill)
      assets = AssetsServiceLive(
        quill,
        ids,
        WalletAssetsServiceLive(quill, FoldersServiceLive(quill, ids), DisplayAssetsLive(quill), icons),
        icons
      )
    } yield MarketPricesLive(quill, ids, assets)

  /** A browser-like caller: keeps the auth cookie the server sets. */
  final case class Caller(routes: Routes[Any, Response], cookie: Ref[Option[String]]) {

    def get(path: String, headers: Headers = Headers.empty): Task[TestResponse] =
      send(Request.get(TestHttp.url(path)).addHeaders(headers))

    def post(path: String, json: String = "", headers: Headers = Headers.empty): Task[TestResponse] =
      send(Request.post(TestHttp.url(path), Body.fromString(json)).addHeaders(headers))

    def put(path: String, json: String, headers: Headers = Headers.empty): Task[TestResponse] =
      send(Request.put(TestHttp.url(path), Body.fromString(json)).addHeaders(headers))

    def delete(path: String, headers: Headers = Headers.empty): Task[TestResponse] =
      send(Request.delete(TestHttp.url(path)).addHeaders(headers))

    def register(username: String, password: String = "correct horse", displayName: String = "Тест") =
      post("/api/auth/register", s"""{"username":"$username","displayName":"$displayName","password":"$password"}""")

    def signIn(username: String, password: String = "correct horse", rememberMe: Boolean = false) =
      post("/api/auth/sign-in", s"""{"username":"$username","password":"$password","rememberMe":$rememberMe}""")

    /** Replaces the zone of the current wallet, keeping its name and reporting currency. */
    def setZone(zone: String): Task[TestResponse] = replaceWallet(Some(zone), None)

    /** Replaces the reporting currency of the current wallet, keeping its name and zone. */
    def setDisplayAsset(asset: Option[String]): Task[TestResponse] = replaceWallet(None, Some(asset))

    private def replaceWallet(zone: Option[String], asset: Option[Option[String]]): Task[TestResponse] =
      for {
        current <- get("/api/wallets/current")
        name = current.str("name").getOrElse("")
        kept = asset.getOrElse(current.str("displayAsset"))
        r <- put(
          "/api/wallets/current",
          s"""{"name":"$name","zone":"${zone.orElse(current.str("zone")).getOrElse("")}","displayAsset":${kept.fold("null")(a => s"\"$a\"")}}"""
        )
      } yield r

    def createWallet(name: String, zone: String = "Europe/Kyiv") = post("/api/wallets", s"""{"name":"$name","zone":"$zone"}""")

    def forget: UIO[Unit] = cookie.set(None)

    private def send(request: Request): Task[TestResponse] =
      for {
        c <- cookie.get
        r <- TestHttp.run(routes, c.fold(request)(v => request.addCookie(Cookie.Request(AuthCookies.Name, v))))
        _ <- ZIO.foreachDiscard(TestApp.setCookie(r))(sc => cookie.set(Option.when(sc.content.nonEmpty)(sc.content)))
      } yield r
  }

  def caller(routes: Routes[Any, Response]): UIO[Caller] = Ref.make(Option.empty[String]).map(Caller(routes, _))

  def setCookie(r: TestResponse): Option[Cookie.Response] = r.headers.get(Header.SetCookie).map(_.value)

  def str(json: Option[Json]): Option[String] = json.collect { case Json.Str(s) => s }
}
