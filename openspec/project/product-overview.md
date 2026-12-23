# Product Overview

## What WalletState is

WalletState is a **personal-finance and investment tracker** built on a
**double-entry ledger**. A user — or a small group such as a family — records every
financial event in a shared **wallet**: spending, income, transfers, currency
exchanges, deposits, bond and crypto purchases, interest and dividends. Holdings in
any asset (fiat, crypto, bonds, stocks, custom assets such as real estate) are
valued in a currency chosen per query using market and user-entered prices.

It runs **self-hosted** on a home server with `docker compose`, and is designed from
the start as a **multi-tenant service** (many isolated wallets on one deployment).
It is also a learning and portfolio project, so engineering quality — strict
typing, a provably balanced ledger, tenant isolation — is a goal in itself.

## Why it exists

- One model of the user's whole financial state, from many banks, exchanges and
  wallets, that the user controls.
- Flexible enough for real-world events: an exchange with a fee is one event; a bond
  purchase is a conversion, not spending; a deposit ladder is a set of deposits.
- Analytics that answer "how much did I spend on X", "what is my net worth in USD",
  "how much does this apartment earn per month net".

## Personas

- **Owner.** Creates a wallet, sets up accounts, records and reviews events,
  analyses spending and investments. Cares about correctness, multi-currency and
  investment tracking.
- **Co-member.** Invited into a wallet (e.g. a partner sharing household finances);
  sees and edits the same wallet.
- **Self-hoster / operator.** Runs the deployment, configures the global asset
  catalogue and maps assets to the daily price jobs (exchange rates, crypto, funds, bonds).
- **Integration (machine).** A bank webhook, a polled API or a file upload that
  feeds raw transactions into a wallet's import queue.
- **AI assistant (machine).** An MCP client such as Claude Code or Claude Desktop
  that a member connects with a personal access token to one wallet: it asks about
  spending and balances, sorts the unsorted queue and records entries through the
  same operations, rules and isolation as the API. The self-hoster can connect one with
  an admin token instead: it keeps the global assets, market prices, price jobs, bond
  terms, distributions and icons, and sees no wallet and no user administration.

## Core use cases

1. **Register and log in**; create a wallet or join one by invite; switch wallets.
2. **Set up the wallet**: account tree in folders (banks, cash, deposits, exchanges,
   brokers, income and expense categories), enabled global assets, custom assets.
3. **Record events** with simple forms (spending, income, transfer, exchange) or a
   full multi-line entry; correct them later — each correction is a new version.
4. **Import** from banks and exchanges into an "unsorted" queue; pair own-account
   transfers; complete half-known events (e.g. a bond purchase seen only as a
   debit).
5. **Track deposits and instruments**: rate, opening and maturity dates, interest;
   bond terms and coupons.
6. **Track subjects** (objects of accounting) — an apartment, a car, a trip — to see
   net income or total cost per subject.
7. **See balances and net worth** at any date, in any currency, using market prices
   for global assets and user prices for custom assets.
8. **Reconcile** with banks via balance assertions ("on date X this account had Y").
9. **Analyse**: spending and income by category, account, subject, period;
   dashboards.

## Scope

**First milestone — foundations**: users and authentication, wallets with
membership and invites, then the ledger core (accounts with types, asset catalogue,
balanced entries with versions, balances). Each later capability builds on this
core.

**Later capabilities** (ordering to be decided): global asset catalogue and price
integrations, custom assets and prices, deposits and instrument terms, subjects,
balance assertions, import pipeline with unsorted queue and transfer matching,
analytics and dashboards, web application.

**Not planned now**: cost basis and realised/unrealised P&L by lots, tax
calculation, budgets, recurring rules — the model leaves room for them.

## Glossary

| Term | Meaning |
| --- | --- |
| **Wallet** | The tenant and isolation boundary. All user data belongs to one wallet; members share it. Has a default reporting currency (`displayAsset`). |
| **User** | An authenticated identity; may be a member of several wallets. |
| **Membership** | A user's role in a wallet: Owner or Member. |
| **Invite** | A short, time-limited code to join a wallet. |
| **Account** | A node of the ledger with a **type**: `Asset` (bank card, cash, deposit, exchange, broker), `Liability` (credit card, loan), `Equity` (opening balances, conversion), `Income` or `Expense` (categories). |
| **Folder** | A node in the tree used to organise accounts (and enabled assets). |
| **Asset** | A unit of value: fiat, crypto, bond, stock, fund, custom (real estate, …). **Global** assets are a shared catalogue; **custom** assets belong to one wallet. |
| **Price** | The value of one asset in another at a moment: market (global), derived from an entry, or manual. |
| **Entry** | A financial event: date, description and N **postings**; balanced per asset; versioned. |
| **Posting** | A signed amount of one asset in one account within an entry, optionally tagged with a subject. |
| **Subject** | An object of accounting (apartment, car, trip, deposit) used to group postings for net income / cost analysis; may link to an asset or account. A subject with deposit terms is a **deposit** (`kind` `Deposit`) whose interest is computed and recorded from a schedule. |
| **Unsorted** | A system account that balances imported postings not yet matched to their counterpart; the entries on it are the review queue («Нерозібране»), where the two halves of an own-account transfer are merged into one. |
| **Conversion** | A system account that balances multi-asset entries per asset. |
| **Balance assertion** | A user statement "account A had amount X of asset Y on date D", checked against postings. |
| **Reporting currency** | The asset all values are converted to for a query; defaults to the wallet's `displayAsset`. |

See [`architecture/domain-model.md`](architecture/domain-model.md) for entity
definitions and invariants.
