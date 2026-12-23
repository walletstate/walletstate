## Why

An administrator keeps the global reference data (assets, market prices, price jobs, bond terms, distributions, icons) only through the admin pages. An AI assistant connected over MCP works in one wallet and cannot reach it, so every bulk correction of the catalogue or of prices is done by hand.

## What Changes

- **A second MCP endpoint, `POST /api/admin/mcp`**, in the same server and on the same code as `/api/mcp`: the same protocol, versions, `Origin` check and stateless JSON. Its tools come from the `Admin` operations of the contract, its server name is `walletstate-admin` and its instructions describe the global data. `/api/mcp` stays as it is and never lists an admin tool.
- **An access token gets a target**: `Wallet` (as today) or `Admin`, which has no wallet. The scope (`Read` | `ReadWrite`), the expiry, the limit of 20 per user, the hash and the one-time secret are the same for both. Only an administrator creates an `Admin` token. Each token is accepted by its own endpoint only.
- **The role is checked on every request**: an `Admin` token works only while its user is an administrator; after a demotion the endpoint answers `AdminRequired`. The tool call runs through the API's own admin routes with a 60-second token of a new type, which only those routes accept; wallet and user routes refuse it, and admin routes keep refusing the wallet one.
- **24 of the 28 admin operations become tools**: global assets, market prices, price jobs with their runs and mappings, global bond terms, global distributions and icons.
- **Operations kept out of MCP say so in the contract**: `listUsers`, `setUserRole` and `setUserPassword` are marked as no tool where they are declared, and a test holds the exact list. `getGlobalIconContent` is no tool already, because it does not answer with JSON.
- **Every admin tool has a summary and a description**, checked by `ContractSpec` as for wallet operations. They appear in OpenAPI too.

**UI (design + web):**
- The dialog «Новий токен доступу» on the profile gets the choice «Гаманець / Адміністрування», shown to administrators only; with «Адміністрування» the wallet field is hidden and a hint says that changes reach every wallet.
- After creation, the endpoint URL and both snippets are the ones of the token's target; the admin server is named `walletstate-admin` in them, so both can be connected side by side.
- The token list shows «Адміністрування» in place of the wallet name.

## Out of scope

- Managing users or their roles over MCP.
- New admin operations: the tools are the operations the API already has.
- An audit log of administrator changes.
- Revoking tokens on a password change: both kinds keep today's rule and are revoked on the profile.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `mcp-server`: the admin endpoint, its tools, the operations marked as no tool, the documentation of admin operations
- `wallets-access-tokens`: the token's target, who may create an `Admin` token, its verification, the profile dialog and list

## Impact

- **Modules:** `mcp` (a catalogue per level, the second endpoint), `auth` (the grant, the loopback token type, the middleware), `common` (the mark on `ApiOperation`), `wallets` area `access` (the tokens), `admin` (texts of the endpoints and the marks; no behaviour change); UI in `design/` and `web/`.
- **Contract:** `createAccessToken` takes `target` (`{ kind: "Wallet", walletId }` or `{ kind: "Admin" }`) in place of `walletId`, and the token view returns it in place of the wallet's id and name; a new error `AccessTokenAdminRequired`. The web app is the only client of these operations and is regenerated with them.
- **Data:** a new `wallets` migration makes `access_tokens.wallet_id` nullable and adds the target, with a check that a `Wallet` token has a wallet and an `Admin` one has none. Existing tokens become `Wallet` tokens and keep working.
- **Isolation:** `access_tokens` belongs to the user and has no wallet RLS, as today. An `Admin` token carries no wallet context, so no wallet data is reachable with it; global reference data is written by administrators only (constitution, §III).
- **Depends on:** nothing in flight. `add-wallets-administration` touches other parts of `wallets`.
