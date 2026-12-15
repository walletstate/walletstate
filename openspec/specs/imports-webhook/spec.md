# imports-webhook Specification

## Purpose

Push-based import: webhook sources with a secret URL that a bank or exchange posts its transactions to, received without a session and processed by the source's mapper, with the URL and its rotation on the source page.

## Requirements

### Requirement: Webhook secret
A source of kind `Webhook` SHALL have a **secret**: 32 random bytes from a secure random
generator, written as 43 URL-safe base64 characters, unique across all wallets, generated when the
source is created. The secret SHALL be part of the source as members read it (`webhook: { secret }`),
so the URL can be copied at any time. `POST /api/imports/sources/{sourceId}/rotate-secret`
(wallet route, tag `Imports`) SHALL replace it with a new one and return `200` with the source.
From then on the old secret matches nothing.

Declared errors: `SourceNotFound(source)` (NotFound).

Authorization: any member of the current wallet.

#### Scenario: Secret is generated
- **WHEN** a member creates a webhook source
- **THEN** the source has a 43-character secret, different from every other source's

#### Scenario: Rotation retires the old URL
- **GIVEN** a source with secret S1
- **WHEN** a member rotates it to S2 and a payload is posted to S1's URL
- **THEN** the response is `200` and no delivery is stored; a payload posted to S2's URL is stored

### Requirement: Receive a webhook delivery
`/api/imports/hooks/{secret}` SHALL be a public route: it carries no session and authorizes only
by the secret. It SHALL always respond `200` with an empty body, so the sender neither retries
nor learns which secrets exist:

- `POST` with a secret of an **active** source: the body is stored as a delivery of the source
  and processed (`imports-ingest`) in the source's wallet before the response;
- `POST` with a secret that matches no source, or matches an inactive one: nothing is stored;
  the attempt is logged without the secret;
- `GET`: nothing is stored (a bank checks that the URL answers before it sends);
- a processing failure after the delivery is stored is logged and never returned to the sender;
  the delivery stays as received, and a re-map processes a delivery that has no items.

The secret SHALL never appear in logs. Deliveries over 1 MiB are stored with the problem
`TooLarge`. The request body limit of the server applies before that.

#### Scenario: Monobank checks the URL
- **WHEN** a `GET` arrives at the URL of a source
- **THEN** the response is `200` and no delivery is stored

#### Scenario: Monobank posts a statement item
- **GIVEN** the active `Auto` source «Mono Black» with the Monobank mapper
- **WHEN** Monobank posts `{ type: "StatementItem", data: { account: "abc", statementItem: { id: "Zx1", time: 1733822400, amount: -81074, currencyCode: 980, mcc: 5411, description: "Сільпо", commissionRate: 0 } } }` to its URL
- **THEN** the response is `200`, the source has a delivery with one `Committed` item, and the wallet has the Сільпо entry

#### Scenario: Unknown secret
- **WHEN** a payload is posted to `/api/imports/hooks/` with a secret no source has
- **THEN** the response is `200` and nothing is stored in any wallet

#### Scenario: Inactive source
- **GIVEN** «Mono Black» is deactivated
- **WHEN** a payload is posted to its URL
- **THEN** the response is `200` and no delivery is stored

#### Scenario: Unreadable body still answers 200
- **WHEN** a body that is not JSON is posted to a source with a `Json` mapper
- **THEN** the response is `200` and the delivery is stored with the problem `Unreadable`

### Requirement: Finding the source by its secret
The ingest SHALL find the source by its secret without a wallet context and without reading any
other wallet's rows: the database lets a transaction that names a secret read only the source with
that secret. Everything after that runs in the source's wallet as any wallet transaction does.

#### Scenario: A secret reads one source only
- **GIVEN** wallets W and X each have a webhook source
- **WHEN** a transaction names W's secret and reads every source without a filter
- **THEN** only W's source is returned

### Requirement: Webhook URL on the source page
The source page of a webhook source SHALL show its full URL (the app's own origin followed by
`/api/imports/hooks/{secret}`), with «Копіювати» (copies it and shows a toast) and «Новий секрет»
(asks for confirmation, warns that the bank must be given the new URL, then shows the new URL).
A new source shows the URL once it is saved. Layout per `design/imports-webhook/`.

#### Scenario: Member copies the URL
- **WHEN** a member presses «Копіювати» on «Mono Black»
- **THEN** the URL is in the clipboard and a toast confirms it

#### Scenario: Member rotates the secret
- **WHEN** a member presses «Новий секрет» and confirms
- **THEN** the page shows a different URL and a toast reminds them to update it at the bank
