# Design

## Context

See `proposal.md` for the motivation. What shapes the approach:

- `ToolCatalog` builds the tools from the endpoint declarations and keeps the `Wallet` level; `McpRoutes` runs a call through the API's own
  routes with a 60-second JWT of a `WalletContext`, typed `Mcp`. `user` and `admin` routes refuse that type.
- `access_tokens.wallet_id` is `NOT NULL`, and `AccessGrant` always has a wallet.
- The contract has 28 admin operations. None has a summary or a description; one (`getGlobalIconContent`) does not answer with JSON.
- The administrator role is never put in a token: `AdminAccess`, a hook of `auth` implemented by `users`, reads it on every request.

Gate 1 (specs, design, tasks) and gate 2 (the mockup) approved by the owner on 2026-12-23. The next stage is the build.

## Goals / Non-Goals

**Goals:** a leaked or misused wallet token can never reach global data; one MCP implementation for both endpoints; a new admin operation
becomes a tool only when someone decides so.

**Non-Goals:** more target kinds, scopes per tool, a merged endpoint for both targets, OAuth for MCP clients.

## Decisions

**1. A second endpoint, not more tools on the first.** The assistant that sorts a wallet reads bank descriptions, which are texts of third
parties; keeping the admin tools out of that session limits what such a text can cause. It also keeps pairs such as `createAsset` and
`createGlobalAsset` apart. This helps only while the two servers are not connected together, so the web gives them separate tokens and names.
Alternatives: one endpoint whose tools depend on the token (the same isolation of rights, but one server name for two very different sets,
and one configuration entry that has to be edited to switch); a separate service (a second deployment for no gain).

**2. The target is a sum type in the contract.** `target: { kind: "Wallet", walletId } | { kind: "Admin" }`, with the wallet's name added in the
view, in the style of the other `kind` bodies. A wallet token without a wallet or an admin token with one cannot be written down.
Alternative: a nullable `walletId` where null means `Admin`; a client that forgets the field would get the stronger token.

**3. One table, still in `wallets/access`.** The two targets share the secret, the hash, the expiry, the limit, the list and the revocation.
`access_tokens` gets the column `target`, and a check ties it to `wallet_id`. `users` would be the natural home of a token without a
wallet, but splitting them means two tables, two lists and one limit across modules. `wallets` reads the role through `auth.AdminAccess`,
not from `users`, so the module boundaries (constitution, §XI) hold.

**4. Each endpoint asks for its own target.** `AccessTokenResolver` gets one method per target, each with its own grant type: a wallet grant has a wallet, an
admin grant has none. A secret of the other target is `InvalidToken` and is not recorded as used. The order of the checks is: known and of
this target, not expired, member or administrator, then `lastUsedAt`.

**5. One implementation with two profiles.** `McpRoutes` is built twice from a profile: path, server name, instructions, tool catalogue, how a secret is
resolved and which context the call gets. The transport, the protocol and the results stay one code.

**6. A new type of internal token, `McpAdmin`.** The admin call carries a `UserContext` of this type for 60 seconds. The middleware lets `admin` accept
session tokens and `McpAdmin`, `user` session tokens only, and `wallet` what it accepts today; `admin` still reads the role. Letting admin routes accept `Mcp`
would open them to wallet tool calls. The internal token never leaves the process.

**7. Tools are opted out in the contract and pinned by a test.** `operation(...)` gets `tool: Boolean = true` beside `readOnly`; the three user operations
pass `false`. `ContractSpec` compares the admin tools and the ones kept out with two literal lists, so an operation added later fails the
check until it is put in one of them. The reasons for the three: a password would end up in a chat transcript, a role change could
give someone administrator rights, and the list of users has no use without the other two.
Alternative: opting in (`tool = true` on 24 operations and 111 wallet ones), noise for the same guarantee.

**8. A demoted administrator keeps the token, which stops working.** The role is read per request, as for the admin pages. `Admin` tokens stay in the list, can be
revoked, and work again if the role returns. Deleting them on demotion would make `users` call `wallets` for a rare case.

## Contract

| Operation | Change |
| --- | --- |
| `POST /api/access-tokens` | `target` in place of `walletId`; new error `AccessTokenAdminRequired` (Forbidden, 403) |
| `GET /api/access-tokens` | `target` in place of `walletId` and `walletName` |
| 24 admin operations | summary and description |
| `POST /api/admin/mcp` | new, outside OpenAPI, like `/api/mcp` |

The 24 tools (9 read, 15 write):

| Group | Read | Write |
| --- | --- | --- |
| Assets | `listGlobalAssets` | `createGlobalAsset`, `updateGlobalAsset` |
| Market prices | `listMarketPrices` | `createMarketPrice`, `updateMarketPrice`, `deleteMarketPrice` |
| Price jobs | `listPriceJobs`, `listPriceRuns`, `getPriceRun`, `listPriceJobAssets` | `startPriceRun`, `addPriceJobAsset`, `changePriceJobAsset`, `removePriceJobAsset` |
| Bond terms | `getGlobalBondTerms` | `setGlobalBondTerms`, `removeGlobalBondTerms` |
| Distributions | `getGlobalDistributions` | `setGlobalDistributions`, `removeGlobalDistributions` |
| Icons | `listGlobalIcons` | `uploadGlobalIcon`, `editGlobalIcon` |

The descriptions are written for an assistant, as on the wallet operations: what it does, units, where the ids come from, and that a write
reaches every wallet.

## Data

`wallets/V0.4.0__access_token_target.sql`: `target TEXT NOT NULL` (`Wallet` | `Admin`), existing rows `Wallet`; `wallet_id` becomes nullable; a check that
`wallet_id` is set exactly for `Wallet`. The table has no RLS, as before: it is read by the caller's user or by the exact hash.

## UI

Screens on the profile, drawn in `design/admin-access-tokens/` (gate 2), starting from `design/access-tokens/`:

| Page | State |
| --- | --- |
| `create-1280` | the dialog of an administrator, «Гаманець» chosen: the new choice above the wallet field |
| `create-admin-1280` | «Адміністрування» and «Читання і зміни» chosen: no wallet field, the hints about the global data |
| `secret-1280-dark` | the token created: the warning, the address and the command of `walletstate-admin` |
| `profile-1280` | the list with a wallet token and an admin one; the text of the card for an administrator |
| `revoke-1280` | the confirmation for an admin token |
| `create-phone-dark` | the dialog on the phone |

The choice is called «Призначення» and stands above the wallet field; it is the `ws-segmented` control of «Доступ» and «Термін дії». The
final texts are in the pages and the README of the mockup. It is shown when `SessionStore.isAdmin()`; the server decides in any case.
Without wallets the message about creating one is shown for «Гаманець» only. `AccessTokenAdminRequired` is an error of the form: «Створити такий токен може лише
адміністратор.» A user who is
not an administrator sees today's texts and dialog.

## Risks / Trade-offs

- **An assistant changes a price or an asset for every wallet by mistake** → read-only is preselected, the hint names the effect, write tools carry the
  hints clients use to ask before a call. There is no undo and no audit log; the access log keeps the tool, the user and the time.
- **Both servers connected in one session** → the separation of decision 1 is lost, though not the rights of each token. The hint in the dialog advises connecting the admin server
  only when it is needed.
- **Texts of 24 operations can be wrong and nothing checks their meaning** → the reviewer reads them against the services.
- **An older server cannot read `Admin` rows** → migrations are forward-only (constitution, §VIII); a rollback restores the backup, as for any release.

## Migration Plan

One release: the migration runs at start, existing tokens keep working, and nothing is needed from the self-hoster. The web and the server are
released together, so the changed token contract has no old client.
