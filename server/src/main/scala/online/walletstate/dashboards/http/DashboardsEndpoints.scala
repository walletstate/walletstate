package online.walletstate.dashboards.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.{ApiLevel, ApiOperation, WalletStateEndpoints}
import online.walletstate.dashboards.domain.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait DashboardsEndpoints extends WalletStateEndpoints {
  private val Tag = "Dashboards"

  private val CardsNote =
    "A card has an optional title, a width of 3, 4, 6, 8 or 12 columns of a 12-column grid, a height of 1 to 6 rows, and a content told apart by its type: NetWorth (net worth of the chosen accounts in up to three currencies, none meaning the wallet's reporting currency), Balances (a line per chosen account or folder, optionally valued in one currency), IncomeExpenses (income, expenses and result of a period per asset, with compare Previous or None; an optional currency, an asset id from listWalletAssets, sums everything in that currency, none meaning each asset on its own), TopCategories (the largest expense or income categories, or top-level folders, of a period, per asset or in an optional currency as in IncomeExpenses; side Expenses or Income, groupBy Categories, Folders or, only with view Pie, FoldersAndCategories: two rings, top-level folders inside and the categories of each outside, where limit counts the folders; limit 3 to 10; an optional view, Bars, the default, or Pie, a pie chart of the shares with limit 3 to 8), Entries (the newest entries that match a filter, limit 3 to 20), Unsorted (the number and balance of the unsorted entries; it has no settings), UpcomingPayments (due and next payments of the chosen deposits and holdings, with subjects, folders, days ahead 30, 90, 180 or 365, and limit 3 to 20), NetWorthTrend (a line chart of the net worth of the chosen accounts and folders over a period, with a step and a currency), IncomeExpensesTrend (bars of income and expenses per step over a filter's period, with show Both, Expenses, Income or Result, income minus expenses, a step and a currency; a filter by subjects or their folders counts the income and expense postings that have one of these subjects themselves, withheld taxes included, so Result is the net income of the subjects together), Allocation (a pie chart of what the net worth of the chosen accounts and folders consists of now, on two levels: groups and the assets of each; groupBy Types, by asset type, Accounts, Folders or Assets, the assets alone; an optional currency, an asset id, none meaning the wallet's reporting currency), MoneyFlow (a flow diagram of a filter's period in one currency: the income, and what was spent, invested in assets, put on deposits and left over; groupBy Folders, top-level folders of categories, assets and deposit accounts, or Categories, each of them on its own; limit 3 to 10 rows of each kind, the rest added up; an optional currency, an asset id, none meaning the wallet's reporting currency; its figures are getCategoryTotals and getPlacementTotals with the same filter and currency) or Ratio (one sum of a period, part, as a percentage of another, whole, drawn as a meter, in one currency; for example expenses of income, or how much of the expenses the net income of some subjects covers; part and whole each have show, a filter and an optional name of 1 to 64 characters; show of part is Income, Expenses or Result, income minus expenses, show of whole Income or Expenses; the figures are getCategoryTotals with the filter of the sum and the card's period and currency; an optional withoutPartSubjects, true leaving out of whole the expenses recorded on the subjects of part, so that the same money is not in both, which has an effect only when part is a Result with subject or folders of subjects in its filter and whole is Expenses without them; an optional goal with kind AtMost or AtLeast and percent, a whole number 1 to 1000; an optional currency, an asset id, none meaning the wallet's reporting currency; the period stands beside part and whole, never inside their filters). NetWorthTrend and Ratio take the period as period, or from and to, with the rules and formats of the ledger filter, and one of them is required; the step of NetWorthTrend is day, week, month, quarter or year, none meaning the one the server picks; its currency is an asset id of listWalletAssets, none meaning the wallet's reporting currency (the same for IncomeExpensesTrend). A relative period of a chart such as last-12-months (the 11 whole months before this one and this one to today) suits a trend. A step that would give more than 400 points is not refused when saving; the chart reports it when shown. IncomeExpenses, TopCategories, Entries, IncomeExpensesTrend and MoneyFlow carry a filter with the parameters of listEntries and getCategoryTotals under the same names and formats (q, period, from, to, kind, account, category, asset, subject, folder, tag, amountMin, amountMax): the lists kind, account, category, asset, subject, folder and tag must be sent, an empty one meaning that the dimension is not set, and the period (period, from or to) is required except in Entries, where no period means all dates; the filters of Ratio have the same parameters and lists without period, from and to; prefer a relative period such as this-month, which stays relative and is resolved each time the card is shown. Empty accounts and folders of NetWorth, NetWorthTrend, Allocation and Balances mean all Asset and Liability accounts, empty subjects and folders of UpcomingPayments all deposits and holdings; a folder stands for everything in it and its sub-folders. Cards flow in their order. Account ids come from listAccounts, folder ids from listFolders with kind Accounts (kind Subjects for UpcomingPayments), subject ids from listDeposits and listHoldings, asset ids of currencies from listWalletAssets; at most 50 distinct accounts or subjects and 50 distinct folders per card. NetWorth, NetWorthTrend and Allocation take an optional prices: All, the default, or Market, which values them like prices=market of getValuation and getNetWorth; a card without it uses all prices. IncomeExpenses, TopCategories, Entries, NetWorthTrend, IncomeExpensesTrend, MoneyFlow and Ratio take an optional ownPeriod: true keeps the card's own period and step when a member looks at the dashboard with a common period or step, which the screen offers and nothing stores; without it the card takes the common ones, except an Entries card without a period, which always lists all dates. Ids are not checked against the wallet. The accounts, subjects and folders of every card that has them, the currencies of a NetWorth card and the cards of a change must be sent, an empty list included; an omitted one is refused. A content of type Unsupported is a placeholder for a stored card that this version of the server cannot read, with its place in the stored dashboard (from 0) and its stored type: in updateDashboard send it back unchanged to keep the stored card as it is (its title, width, height and position may change), or leave it out to delete the card; it cannot be used in createDashboard."

  val listDashboards =
    Endpoint(RoutePattern.GET / "api" / "dashboards")
      .walletStateEndpoint(Tag)
      .summary("List dashboards")
      .description(
        s"Returns every dashboard of the wallet, shared by its members, in their order (the first is the main one), each with its version and its cards. A dashboard holds configuration only: the cards' figures come from the other endpoints, for example the valuation and the balances. $CardsNote"
      )
      .out[List[DashboardView]]

  val createDashboard =
    Endpoint(RoutePattern.POST / "api" / "dashboards")
      .walletStateEndpoint(Tag)
      .summary("Create a dashboard")
      .description(
        s"Creates a dashboard with a name and cards after the existing ones, at version 1; a wallet has at most 20 dashboards and a dashboard at most 40 cards. $CardsNote"
      )
      .in[CreateDashboardBody]
      .out[DashboardView](Status.Created)
      .errors[DashboardLimitReached]
      .validates(DashboardsValidation.create)

  val updateDashboard =
    Endpoint(RoutePattern.PUT / "api" / "dashboards" / DashboardId.path("dashboardId"))
      .walletStateEndpoint(Tag)
      .summary("Change a dashboard")
      .description(
        s"Replaces the name and all cards of a dashboard with the ones sent, so send every card to keep. It needs the dashboard's current version, as listed; if another change was saved meanwhile it fails with DashboardVersionConflict and nothing changes. Returns the dashboard with its next version. $CardsNote"
      )
      .in[UpdateDashboardBody]
      .out[DashboardView]
      .errors[DashboardNotFound | DashboardVersionConflict | DashboardCardNotStored]
      .validates(DashboardsValidation.update)

  val moveDashboard =
    Endpoint(RoutePattern.POST / "api" / "dashboards" / DashboardId.path("dashboardId") / "move")
      .walletStateEndpoint(Tag)
      .summary("Move a dashboard")
      .description(
        "Moves a dashboard to a position (from 0) among the wallet's dashboards; a position past the end places it last. The dashboard at position 0 is the main one. Returns all dashboards in their new order; versions do not change."
      )
      .in[MoveDashboardBody]
      .out[List[DashboardView]]
      .errors[DashboardNotFound]
      .validates(DashboardsValidation.move)

  val deleteDashboard =
    Endpoint(RoutePattern.DELETE / "api" / "dashboards" / DashboardId.path("dashboardId"))
      .walletStateEndpoint(Tag)
      .summary("Delete a dashboard")
      .description(
        "Deletes a dashboard with its cards for good, without a version check, and renumbers the others; the last one may be deleted too."
      )
      .out[Unit](Status.NoContent)
      .errors[DashboardNotFound]

  val endpoints: List[ApiOperation] = List(
    listDashboards.operation("listDashboards", ApiLevel.Wallet),
    createDashboard.operation("createDashboard", ApiLevel.Wallet),
    updateDashboard.operation("updateDashboard", ApiLevel.Wallet),
    moveDashboard.operation("moveDashboard", ApiLevel.Wallet),
    deleteDashboard.operation("deleteDashboard", ApiLevel.Wallet)
  )
}

object DashboardsEndpoints extends DashboardsEndpoints
