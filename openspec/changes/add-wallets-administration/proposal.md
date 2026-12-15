## Why

Wallets must be manageable over time: members leave or are removed, ownership changes hands, wallets get deleted, invites get revoked.

## What Changes

- List members (with user names via `users.api`), remove a member, leave, transfer ownership.
- List and revoke invites.
- Delete a wallet — each module deletes its own wallet data through its `api` (no module touches another's tables).

**UI (design + web):**
- Wallet settings: members list (remove, transfer ownership, leave), invites list (revoke).
- Delete wallet behind an explicit confirmation.

## Capabilities

### New Capabilities
- `wallets-administration`: member lifecycle, ownership transfer, wallet deletion, invite management

### Modified Capabilities
- None

## Impact

- **Module:** `wallets`; UI in `design/` and `web/`
- **Depends on:** `add-wallets-membership`, `scaffold-web-foundation`
- Wallet deletion becomes a cross-module operation through published interfaces.
- **Leaving members and imports** (from `add-imports-webhook`): an `Auto` import source writes entries as its
  `updatedBy` (the member who last saved it). When a member leaves or is removed, their sources
  must be deactivated or reassigned to another member. `imports` is another module, so this goes through its `api`.
- **Leaving members and invites** (from `add-wallets-membership`): any member may create invites, so a
  removed member's unexpired invites must be deleted with their membership, or they could come back.

> Status: short proposal — to be reviewed, then expanded with specs, design and tasks before implementation.
