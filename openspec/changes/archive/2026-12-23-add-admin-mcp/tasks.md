# Tasks

## 1. Design

- [x] 1.1 Start `design/admin-access-tokens/` with `tools/design/new_mockup.py` and draw the pages listed in `design.md`, with invented names; `node tools/check-mockups.mjs` passes and every page was looked at
- [x] 1.2 README of the folder; glossary entry for what a token opens («Гаманець», «Адміністрування»)
- [x] 1.3 Owner's approval (gate 2); README status and `design/mockups.md`

## 2. Contract

- [x] 2.1 `target` in the create body and the token view, `AccessTokenAdminRequired`; the validation test covers both kinds and an unknown one
- [x] 2.2 `tool` on `ApiOperation`, `false` on `listUsers`, `setUserRole` and `setUserPassword`; `ContractSpec` pins the lists of admin tools and of operations kept out (scenario «A new admin operation needs a decision»)
- [x] 2.3 Summaries and descriptions of the 24 admin tools, checked against the services; `ContractSpec` requires them (scenario «Every admin tool is documented»)
- [x] 2.4 `sbt updateContract`; the codegen tests pass and the diff is committed

## 3. Backend

- [x] 3.1 Migration `wallets/V0.4.0__access_token_target.sql`; `node tools/check-migrations.mjs` passes, a test migrates a token of the earlier schema (scenario «Tokens from before the targets»)
- [x] 3.2 Token service: create, list and revoke with the target; service tests «An administrator creates an admin token», «Only administrators create admin tokens», «Limit of tokens» across both targets, «Admin tokens after a demotion»
- [x] 3.3 `AccessTokenResolver` with a method and a grant per target; tests «An administrator who lost the role», expired and revoked admin tokens, a secret of the other target leaves `lastUsedAt` alone
- [x] 3.4 `TokenType.McpAdmin` and the middleware; `AuthSpec` covers every token type on every level (scenario «The internal credential stays on its level»)
- [x] 3.5 `ToolCatalog` per level and `McpRoutes` from a profile, with the admin server name and instructions; the existing MCP tests pass with only the token fixtures changed
- [x] 3.6 Admin endpoint in `WalletStateServer`; route tests «Admin handshake», «A wallet token on the admin endpoint», «An admin token on the wallet endpoint», «Foreign origin on the admin endpoint», «Not a REST credential»
- [x] 3.7 Tool tests «Read-write token lists the admin tools», «Read-only admin token lists only reads», «User administration is not a tool», «Correcting a market price», «A typed error of an admin tool», «Read-only admin token cannot write», «Admin secrets stay out of logs»

## 4. Web

- [x] 4.1 Create dialog: the choice for administrators, the wallet field, hints and errors per target; unit tests «The choice is for administrators», «An administrator without a wallet», «The role is gone when the dialog is sent»
- [x] 4.2 Address and snippets per target; unit tests of both snippets for `walletstate-admin`
- [x] 4.3 List, card texts and the revoke dialog per target; unit test «Revoking an admin token»
- [x] 4.4 Ukrainian translations of every new text; `npm run check` passes

## 5. E2E

- [x] 5.1 «Creating an admin token»: an administrator creates it on the profile, a client lists the tools and corrects a price through `/api/admin/mcp`, the admin page shows it, and the token stops after it is revoked
- [x] 5.2 The existing token tests pass on the new contract, and a user who is not an administrator has no choice in the dialog

## 6. Docs sync

- [x] 6.1 `domain-model.md` (AccessToken, the `mcp` module), `coding-rules.md` (`tool`, texts of admin tools, token types), `monorepo-structure.md`, `tech-stack.md`
- [x] 6.2 `product-overview.md`: the assistant of the self-hoster; the purposes of the specs `mcp-server` and `wallets-access-tokens`
