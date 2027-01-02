# Current mockups

Which mockup to follow for each screen. The folders keep every approved mockup as it was, so early
ones show screens that later changes redrew.

- **Start from** gives the page's layout and content; **also** gives the parts and states approved elsewhere.
- What is not in this table for a screen is history: do not copy from it.
- The frame (logo, navigation, top bar) always comes from [shell/app.html](shell/app.html). The mockups before
  2026-12-14 show the old logo, and some show an older navigation.
- If a mockup and the capability's spec differ, the spec wins.

A change that redraws a screen updates its row; `node tools/check-mockups.mjs` fails when an approved folder
is missing here or a link is broken.

## Home

| Screen | Start from | Also |
| --- | --- | --- |
| Головна, дашборди | [dashboards/home-1600](dashboards/mockup/home-1600.html) | edit mode: [dashboards/edit-1600](dashboards/mockup/edit-1600.html); card editor: [dashboards/editor-networth-1600](dashboards/mockup/editor-networth-1600.html); phone: [dashboards/home-phone-dark](dashboards/mockup/home-phone-dark.html); all of [dashboards](dashboards/README.md); cards «Витрати й доходи» and «Топ категорій», their editor and states: [dashboard-spending-cards](dashboard-spending-cards/README.md); cards «Операції», «Нерозібране» and «Найближчі виплати», their editor and states: [dashboard-activity-cards](dashboard-activity-cards/README.md); cards «Чиста вартість у часі» and «Витрати й доходи в часі», sums in one currency, the period «12 місяців», their editors and states: [dashboard-chart-cards](dashboard-chart-cards/README.md); «Топ категорій» as a ring, its editor and states: [dashboard-category-pie-card](dashboard-category-pie-card/README.md); folders and their categories on two rings: [dashboard-category-rings](dashboard-category-rings/README.md); the choice of prices in both net worth cards: [net-worth-price-source](net-worth-price-source/README.md); card «Розподіл балансу», its editor and states: [dashboard-allocation-card](dashboard-allocation-card/README.md); «Результат» in «Витрати й доходи в часі», its editor and states: [dashboard-net-income](dashboard-net-income/README.md); the common period, step and currency of a dashboard, the mark «власний період» and its checkbox: [dashboard-period](dashboard-period/README.md); how the diagram stays while its rows scroll: [fix-dashboard-rings-scroll](fix-dashboard-rings-scroll/README.md); card «Рух коштів», its editor and states: [dashboard-money-flow-card](dashboard-money-flow-card/README.md); card «Співвідношення» with its meter, editor and states: [dashboard-ratio-card](dashboard-ratio-card/README.md); a card this version cannot show: [keep-unknown-dashboard-cards](keep-unknown-dashboard-cards/README.md) |

## Account and wallet

| Screen | Start from | Also |
| --- | --- | --- |
| Sign-in, registration | [sign-in-and-wallets/sign-in](sign-in-and-wallets/mockup/sign-in.html), [sign-in-and-wallets/register](sign-in-and-wallets/mockup/register.html) | errors and closed registration: [sign-in-and-wallets/sign-in-error-phone](sign-in-and-wallets/mockup/sign-in-error-phone.html), [sign-in-and-wallets/register-closed-phone](sign-in-and-wallets/mockup/register-closed-phone.html) |
| First wallet, joining by code | [wallet-membership/welcome](wallet-membership/mockup/welcome.html), [wallet-membership/join](wallet-membership/mockup/join.html) | phone: [sign-in-and-wallets/welcome-phone-dark](sign-in-and-wallets/mockup/welcome-phone-dark.html), [wallet-membership/join-member-phone](wallet-membership/mockup/join-member-phone.html) |
| Wallet switcher, new wallet | [wallet-membership/switcher](wallet-membership/mockup/switcher.html) | dialog: [sign-in-and-wallets/create-wallet-dark](sign-in-and-wallets/mockup/create-wallet-dark.html) |
| Settings | [wallet-membership/settings-owner](wallet-membership/mockup/settings-owner.html) | time zone: [wallet-settings/settings-zone-picker](wallet-settings/mockup/settings-zone-picker.html), [wallet-settings/settings-confirm-dark](wallet-settings/mockup/settings-confirm-dark.html); invitation: [wallet-membership/invite-dark](wallet-membership/mockup/invite-dark.html) |
| Profile | [page-layouts/profile](page-layouts/mockup/profile.html) | errors and phone: [user-management/profile](user-management/mockup/profile.html), [user-management/profile-phone-dark](user-management/mockup/profile-phone-dark.html); «Доступ для AI»: [access-tokens/profile-1280](access-tokens/mockup/profile-1280.html), all of [access-tokens](access-tokens/README.md); for administrators all of [admin-access-tokens](admin-access-tokens/README.md) |

## Ledger

| Screen | Start from | Also |
| --- | --- | --- |
| Рахунки | [page-layouts/accounts](page-layouts/mockup/accounts.html) | narrow and phone: [page-layouts/accounts-1024](page-layouts/mockup/accounts-1024.html), [real-data-fixes/accounts-phone](real-data-fixes/mockup/accounts-phone.html); no reporting currency: [prices/accounts-no-currency-phone](prices/mockup/accounts-no-currency-phone.html); tag filter: [tags/trees](tags/mockup/trees.html); drag, move, delete: [accounts/drag](accounts/mockup/drag.html), [accounts/move-dialog](accounts/mockup/move-dialog.html), [accounts/delete-folder](accounts/mockup/delete-folder.html); balances on a date: [analytics-groupings/accounts-date-1600](analytics-groupings/mockup/accounts-date-1600.html), [analytics-groupings/accounts-date-phone-dark](analytics-groupings/mockup/accounts-date-phone-dark.html) |
| New or edited account, category, folder | [accounts/account-dialog](accounts/mockup/account-dialog.html) | icon: [icons/main](icons/mockup/main.html), [category-icons/picker](category-icons/mockup/picker.html); asset choice: [wallet-assets/account-picker](wallet-assets/mockup/account-picker.html); tags: [tags/tag-input](tags/mockup/tag-input.html); folder: [folders/folder-dialog](folders/mockup/folder-dialog.html) |
| Категорії | [real-data-fixes/income](real-data-fixes/mockup/income.html) | rows follow «Рахунки»; archived and empty: [accounts/expenses-archived](accounts/mockup/expenses-archived.html), [accounts/empty-phone](accounts/mockup/empty-phone.html); icons: [category-icons/tree](category-icons/mockup/tree.html) |
| Account page | [page-layouts/account](page-layouts/mockup/account.html) | register filters: [entry-filters/account-1440](entry-filters/mockup/account-1440.html); narrow: [page-layouts/account-1024-dark](page-layouts/mockup/account-1024-dark.html); phone: [entries/account-phone](entries/mockup/account-phone.html) |
| Операції | [page-layouts/entries](page-layouts/mockup/entries.html) | filters: [entry-filters/entries-2000](entry-filters/mockup/entries-2000.html), [entry-filters/entries-1280-sheet](entry-filters/mockup/entries-1280-sheet.html), «Свій період»: [fix-qa-visual-polish/period-1800](fix-qa-visual-polish/mockup/period-1800.html), [fix-qa-visual-polish/period-1280-sheet](fix-qa-visual-polish/mockup/period-1280-sheet.html), [entry-filters/entries-phone](entry-filters/mockup/entries-phone.html); link to «Нерозібране»: [unsorted/entries-link-1280](unsorted/mockup/entries-link-1280.html); empty: [entries/events-empty-phone](entries/mockup/events-empty-phone.html); the column scrolls on its own: [fix-entries-filter-scroll/entries-2000](fix-entries-filter-scroll/mockup/entries-2000.html) |
| Entry dialog | [entries/dialog-spending](entries/mockup/dialog-spending.html), [entries/dialog-exchange](entries/mockup/dialog-exchange.html) | «Розширена»: [fix-qa-visual-polish/advanced-1024](fix-qa-visual-polish/mockup/advanced-1024.html); subject: [subjects/entry-spending](subjects/mockup/entry-spending.html); version conflict: [entries/dialog-conflict](entries/mockup/dialog-conflict.html) |
| Entry page | [unsorted/merged-entry-1280](unsorted/mockup/merged-entry-1280.html) | subjects on postings: [subjects/entry-page](subjects/mockup/entry-page.html); delete: [entries/delete-phone](entries/mockup/delete-phone.html) |
| Нерозібране | [unsorted/unsorted-1280](unsorted/mockup/unsorted-1280.html) | all of [unsorted](unsorted/README.md) |
| Аналітика, «Доходи й витрати» | [analytics-trends/income-1600](analytics-trends/mockup/income-1600.html) | all of [analytics-trends](analytics-trends/README.md); own dates of the comparison: [analytics](analytics/README.md); by account and by subject, folders only: [analytics-groupings/by-account-1600](analytics-groupings/mockup/by-account-1600.html), all of [analytics-groupings](analytics-groupings/README.md); the scroll of the filter column: [fix-entries-filter-scroll/analytics-1600](fix-entries-filter-scroll/mockup/analytics-1600.html) |
| Аналітика, «Чиста вартість» | [net-worth-price-source/networth-1600](net-worth-price-source/mockup/networth-1600.html) | [net-worth-price-source/networth-phone-dark](net-worth-price-source/mockup/networth-phone-dark.html), states: [analytics-trends/states-1280](analytics-trends/mockup/states-1280.html); the scroll of the filter column: [fix-entries-filter-scroll](fix-entries-filter-scroll/README.md) |

## Subjects and instruments

| Screen | Start from | Also |
| --- | --- | --- |
| Об'єкти | [subjects/main](subjects/mockup/main.html) | rows follow «Рахунки»; tabs «Об'єкти» and «Інструменти»: [bonds/main](bonds/mockup/main.html); dialog: [subjects/subject-dialog](subjects/mockup/subject-dialog.html); phone: [subjects/subjects-phone-dark](subjects/mockup/subjects-phone-dark.html) |
| Інструменти | [holding-payments/instruments](holding-payments/mockup/instruments.html) | blocks: [bonds/instruments-tab](bonds/mockup/instruments-tab.html), [distributions/main](distributions/mockup/main.html); deposits: [deposits/deposits-tab](deposits/mockup/deposits-tab.html); phone: [bonds/instruments-phone](bonds/mockup/instruments-phone.html); narrower than 1020 px the actions of «До запису» are under the sum |
| Subject page, report | [subjects/subject-page](subjects/mockup/subject-page.html) | two columns as [holding-payments/main](holding-payments/mockup/main.html); all time: [subjects/subject-page-all](subjects/mockup/subject-page-all.html); phone: [subjects/subject-page-phone](subjects/mockup/subject-page-phone.html) |
| Deposit | [deposits/deposit-page](deposits/mockup/deposit-page.html) | two columns as [holding-payments/main](holding-payments/mockup/main.html); dialogs: [deposits/terms-dialog](deposits/mockup/terms-dialog.html), [deposits/record-dialog](deposits/mockup/record-dialog.html) |
| Bond, fund or stock holding | [holding-payments/main](holding-payments/mockup/main.html) | forecast: [distributions/fund-holding-page](distributions/mockup/fund-holding-page.html); dialogs: [holding-payments/record-part](holding-payments/mockup/record-part.html), [holding-payments/link-dialog](holding-payments/mockup/link-dialog.html), [holding-payments/payout-dialog](holding-payments/mockup/payout-dialog.html), [distributions/record-dialog](distributions/mockup/record-dialog.html) |

## Assets

| Screen | Start from | Also |
| --- | --- | --- |
| Активи | [real-data-fixes/assets](real-data-fixes/mockup/assets.html) | icons: [fiat-currencies/tree](fiat-currencies/mockup/tree.html); dialogs: [wallet-assets/catalogue-dialog](wallet-assets/mockup/catalogue-dialog.html), [fiat-currencies/catalogue](fiat-currencies/mockup/catalogue.html), [wallet-assets/move-dialog](wallet-assets/mockup/move-dialog.html); phone: [real-data-fixes/assets-phone](real-data-fixes/mockup/assets-phone.html) |
| Asset page | [asset-price-chart/asset-1600](asset-price-chart/mockup/asset-1600.html) | states of the card «Ціни»: [asset-price-chart/states-1280](asset-price-chart/mockup/states-1280.html); price dialog: [prices/main](prices/mockup/main.html); two columns as [holding-payments/main](holding-payments/mockup/main.html); bond terms, distributions: [bonds/asset-bond-page](bonds/mockup/asset-bond-page.html), [distributions/asset-fund-page](distributions/mockup/asset-fund-page.html); no price: [prices/asset-custom](prices/mockup/asset-custom.html); phone: [asset-price-chart/asset-phone-dark](asset-price-chart/mockup/asset-phone-dark.html) |

## Import

| Screen | Start from | Also |
| --- | --- | --- |
| Sources and source page | [imports-webhook/main](imports-webhook/mockup/main.html), [imports-webhook/source](imports-webhook/mockup/source.html) | all of [imports-webhook](imports-webhook/README.md) |
| Mappers and lookups | [imports-mappers/main](imports-mappers/mockup/main.html), [imports-mappers/mapper-editor](imports-mappers/mockup/mapper-editor.html) | all of [imports-mappers](imports-mappers/README.md); «Джерела» is now the first tab; a narrow mapper page has the tabs «Мапер» and «Перевірка» and fields as blocks: spec `imports-mappers`; lookup records table: [fix-qa-visual-polish/lookup-1440](fix-qa-visual-polish/mockup/lookup-1440.html), [fix-qa-visual-polish/lookup-phone](fix-qa-visual-polish/mockup/lookup-phone.html) |

## Administration

| Screen | Start from | Also |
| --- | --- | --- |
| Global assets | [fiat-currencies/admin](fiat-currencies/mockup/admin.html) | empty on the phone: [assets/admin-empty-phone](assets/mockup/admin-empty-phone.html); dialog: [fiat-currencies/asset-dialog](fiat-currencies/mockup/asset-dialog.html) |
| Global asset page | [prices/admin-prices](prices/mockup/admin-prices.html) | bond terms, distributions: [bonds/bond-terms-dialog](bonds/mockup/bond-terms-dialog.html), [distributions/distributions-dialog](distributions/mockup/distributions-dialog.html) |
| Market prices | [admin-prices/list-1600](admin-prices/mockup/list-1600.html) | all of [admin-prices](admin-prices/README.md); the scroll of the filter column: [fix-entries-filter-scroll](fix-entries-filter-scroll/README.md) |
| Users | [user-management/admin-users](user-management/mockup/admin-users.html) | dialogs: [user-management/dialogs-dark](user-management/mockup/dialogs-dark.html) |
| Icons | [icons/admin-icons](icons/mockup/admin-icons.html) |  |
| Ціни з джерел, job page | [price-jobs/jobs-1280](price-jobs/mockup/jobs-1280.html), [price-jobs/job-problems-1280](price-jobs/mockup/job-problems-1280.html) | all of [price-jobs](price-jobs/README.md) |

## Outdated parts

| Mockup | What no longer holds |
| --- | --- |
| `accounts/main`, `folders/*`, `entries/accounts-balances`, `prices/accounts`, `real-data-fixes/main` | narrow list of accounts: rows are now columns, with a toolbar that has filters at the start |
| `entries/main`, `tags/main`, `tags/register`, `tags/phone-dark` | operations and register before the shared filters; the tag is one of the filter sections |
| `entries/account-page`, `entries/entry-page`, `prices/main`, `subjects/subject-page`, `deposits/deposit-page` | one column: facts and actions are now in a side column |
| `subjects/entry-advanced`, `entries/dialog-advanced` | postings in one row: each is now a block |
| `real-data-fixes/advanced`, `real-data-fixes/advanced-phone` | the posting block: account, subject and asset with amount each on their own line now, the asset 10.5rem wide |
| `imports-mappers/lookup-editor` | records table column widths: see `fix-qa-visual-polish/lookup-1440` |
| `deposits/deposits-tab`, `deposits/subjects-tree` | the tab «Депозити»: it is «Інструменти» now |
| `bonds/holding-page`, `bonds/payout-dialog` | one payment for all accounts: payments are split per account |
| `wallet-assets/main`, `wallet-assets/disabled-dark`, `real-data-fixes/assets` | the card «Валюта звітності»: it is in «Налаштування» now |
| `assets/catalogue*`, `assets/settings-admin-menu` | the catalogue as a page under Settings: it is a dialog of «Активи» now |

Not drawn as screens but current: the icon sets [category-icons](category-icons/README.md),
[crypto-assets](crypto-assets/README.md) and [fiat-currencies](fiat-currencies/README.md), and
[shell](shell/README.md) for the frame's layouts and menus.
