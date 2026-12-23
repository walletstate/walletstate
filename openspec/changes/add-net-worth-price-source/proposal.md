## Why

Net worth uses the latest price of any source, so a member's own trade or manual price can set the value of a global asset
until the next market price. A line that should follow the market then jumps with the member's own trades. Members want to choose to value global
assets by market prices.

## What Changes

- **Price source of the net worth:** «Усі ціни» (as now, the default) or «Ринкові ціни». With market prices, own exchanges and manual
  prices between global assets are left out, currencies included. A custom asset keeps its own prices, since it has no others.
- **Nothing disappears:** what market prices cannot value is valued by all prices, as now, and is named as «за власними цінами».
  «Не враховано» stays for what has no price at all.
- **«Чиста вартість» in «Аналітика»** and the card **«Чиста вартість у часі»** get the choice.
- **The card «Чиста вартість»** gets it too, so that a figure and the line beside it can agree.

**UI (design + web):** a select «Ціни» on the net worth tab and in the editor of the two cards; the line «За власними цінами» under
a chart and a figure (`design/net-worth-price-source/`).

Not in this change: the choice for «Рахунки», the card «Баланси», and income and expenses in one currency; a setting of the whole wallet; loading market prices
(the price jobs do that).

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `wallets-prices`: conversion by market prices; the price source of the valuation
- `wallets-analytics`: the price source of the net worth over time and its tab
- `dashboards`: the setting `prices` of the two net worth cards

## Impact

- **Modules:** `wallets`, areas `prices` and `analytics` (the rule and two endpoints); `dashboards` (configuration of two card types). `Prices` in
  `wallets.api` takes the price source, all prices by default.
- **API:** optional `prices` on `GET /api/valuation` and `GET /api/analytics/net-worth`, and the new list `ownPriced` in both answers. Without `prices` the
  figures do not change.
- **Isolation:** no new table and no migration. Manual prices and postings are read in the wallet's transaction under forced RLS; market
  prices are global reference data.
- **MCP:** the parameter in two tools and the setting in the description of cards.
- **Compatibility:** stored cards and saved links work as before. An older version ignores the setting and shows all prices.
- **Order:** after `add-dashboard-category-pie-card` (pull request 35), which changes the same requirements and files of `dashboards`.
