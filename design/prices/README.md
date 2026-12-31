# Ціни

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/VbQSvjeMBdPboEY2XK4bWP> — «WalletState — ціни» |
| Approved version | `1795776458-f3a4`, approved by the owner on 2026-11-27 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-prices` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Актив · ціни з трьох джерел · широкий · світла: «Долар США» with the card «У гаманці», the price table («Найновіші зверху») with the source badges «ринкова» (neutral), «ручна» (`pill-pos`) and «з обміну» (`pill-accent`, linked to the entry), the «Інший актив» filter, the actions menu on the manual row, «Показати ще» |
| `mockup/price-dialog.html` | Нова ціна · ціна вже є · світла: the dialog over «Актив», the counter-asset select (enabled wallet assets), the direction toggle «1 $ = … ₴» / «1 ₴ = … $», date-time with `PriceTaken` shown under the field, the value |
| `mockup/asset-custom.html` | Власний актив без ціни · темна: «Квартира на Подолі» with an empty state «Ціни ще немає» that explains the asset is left out of net worth, and «Додати ціну» |
| `mockup/accounts.html` | Рахунки · чиста вартість · широкий · світла: the net-worth card (total in the reporting currency, «Не враховано» chip linking to the asset), `≈` value under foreign-currency balances, folder sums, «не враховано» for an unpriced folder, only Asset and Liability accounts counted |
| `mockup/admin-prices.html` | Адмін · ринкові ціни · широкий · світла: «Глобальні активи» → «Bitcoin» (`admin/assets/:id`), the market price table with actions menu, «Додати ціну» |
| `mockup/asset-phone-dark.html` | Ціни активу · телефон · темна: the price table as a list, source badges, the manual row marked «натисніть, щоб змінити», «Додати ціну», the floating «Нова операція» |
| `mockup/accounts-phone.html` | Рахунки · телефон · світла: the net-worth card, the «Не враховано» link, the tree with `≈` under foreign-currency balances |
| `mockup/accounts-no-currency-phone.html` | Без звітної валюти · телефон · темна: the card without a total, explaining the reporting currency and linking to settings («Обрати в налаштуваннях»); the tree shows native balances only |

## Decisions shown in the mockups

- Prices are shown in the direction whose value is ≥ 1, as entered. The dialog lets the user enter the other direction, and the stored value is kept as entered.
- Source badges: «ринкова» is a neutral pill; «ручна» is `pill-pos`; «з обміну» is `pill-accent` and links to the entry that produced the price.
- Manual prices have an actions menu (edit, delete). Market and derived prices are read-only.
- The price dialog takes the counter-asset from enabled wallet assets only, has the direction toggle, date-time and value. An existing price for the same pair and moment is refused: `PriceTaken` is shown on the date field.
- A custom asset without a price shows an empty state explaining that it is left out of net worth until a price is added. Custom assets have no market prices.
- The accounts screen shows a net-worth card: the total in the reporting currency, and «Не враховано» chips that link to the asset with no price. Only Asset and Liability accounts count toward it.
- Foreign-currency balances carry `≈ value` in the reporting currency; folder sums are shown; an unpriced folder shows «не враховано».
- Without a reporting currency the card does not show a total and links to settings. In the web app it links to the «Активи» screen instead, where the reporting currency is set (decided after approval).
- Admin market prices live on a new admin page per global asset (`admin/assets/:id`).
- On the phone the price table becomes a list.
- No chart (owner decision). Replaced on 2026-12-31: the chart is in [asset-price-chart](../asset-price-chart/README.md).

## Gaps

- Not drawn: the edit and delete dialogs of a manual price. They reuse the price dialog and the standard destructive confirmation (`design/patterns/destructive.html`).
- Not drawn: loading and error states. They follow `design/patterns` (`errors-states.html`).
- No chart of price history (owner decision, replaced on 2026-12-31, see above).
- Static screens: dialogs are drawn open over their pages; no interaction, focus or keyboard behaviour is shown. Behaviour is in the spec.
- The dialog artboard (`price-dialog.html`) carries a copy of the «Актив» markup behind it. The Artifact embeds it as a live component (`<dc-import name="Main">`); in the snapshot it is inlined, so a later change to `main.html` does not reach that page by itself.
- Helper styles that are not in `design/styles.css` are kept inline in each page's `<style>`: `.prices` (table cell alignment), `.approx` and `.folder-sum` (small grey value labels), and `.stack` (right-aligned value column on phone). In the web app `.prices` became the design-system class `.report-table-records`; the others are expressed with existing classes (`tree-balance`, `row-balance`, `balance-list`), and on the phone the `≈` value sits inline next to the balance.
- The artifact's `theme` lever (`data-props`) is fixed per artboard in the snapshot: each page has the theme it was drawn in.
- The artifact's stylesheet upload (`/_blob/c7ab98fb3e7ed0b6603683a0c51dda52`, the bundled `design/tokens/*.css`) is replaced by `../../styles.css`. The artifact's Google Fonts link and its `project/ds/walletstate` tokens are not copied; the fonts come from `design/tokens/fonts.css` through `design/styles.css`.
- Sample data differs between artboards: prices and amounts on each screen are drawn independently and do not add up across screens.
- Layout depends on viewport width (media queries): open a mockup page at its artboard width, or use `mockup/index.html`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1795776458-f3a4` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
