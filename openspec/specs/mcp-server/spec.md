# mcp-server Specification

## Purpose

The MCP endpoints in the `mcp` module: `POST /api/mcp` for one wallet and `POST /api/admin/mcp` for the global data speak the Model Context Protocol over stateless Streamable HTTP (JSON-RPC 2.0, protocol versions 2025-06-18 and 2025-11-25) for personal access tokens; every wallet-level operation of the API is one tool of the first and every admin-level operation, user administration excepted, one tool of the second, generated from its endpoint declaration, with its input schema, description and read/write hints, and a call runs the API's own route in-process as the token's user; read-only tokens see and call only the read tools; Origin and authentication checks.

## Requirements

### Requirement: MCP endpoint
The server SHALL serve the Model Context Protocol over Streamable HTTP at `POST /api/mcp`,
stateless: every request is one JSON-RPC 2.0 message or notification, authenticated by
`Authorization: Bearer <access token>`, and answered with `application/json` (no event stream,
no `Mcp-Session-Id`). It SHALL support protocol versions `2025-06-18` and `2025-11-25`, answering
`initialize` with the requested version when supported and the latest otherwise, and the methods
`initialize`, `notifications/initialized` (`202`, no body), `ping`, `tools/list` and
`tools/call`; any other method is JSON-RPC error `-32601`, a malformed message `-32700` or
`-32600`. `GET` and `DELETE` on the endpoint SHALL answer `405`. A request with an `Origin`
header that is `null`, cannot be parsed or names another host than the request's SHALL be
refused with `403`. The endpoint is
not part of the OpenAPI contract.

`initialize` SHALL return the server name `walletstate`, the build version, the capability
`tools` and instructions describing the model in short: a wallet, double-entry entries with
signed postings balanced per asset, `Income` and `Expense` accounts as categories, the `Unsorted`
queue, amounts as decimal strings in the asset's units, dates in the wallet's zone, and that an
update needs the current `version` of the entry.

#### Scenario: Handshake
- **WHEN** a client sends `initialize` with protocol version `2025-06-18` and a valid token
- **THEN** the result has protocol version `2025-06-18`, server name `walletstate`, the `tools` capability and the instructions

#### Scenario: No token
- **WHEN** a request has no bearer token
- **THEN** the response is `401` with `NoToken` and a `WWW-Authenticate: Bearer` header

#### Scenario: Unknown method
- **WHEN** a client sends `resources/list`
- **THEN** the response is a JSON-RPC error `-32601`

#### Scenario: Foreign origin
- **WHEN** a request carries `Origin: https://evil.example` to a server on another host
- **THEN** the response is `403` and nothing is executed

### Requirement: Tools from the wallet operations
On `/api/mcp`, `tools/list` SHALL list one tool per wallet-level operation of the API contract, and
only those: user-level, admin and public operations are never tools of this endpoint, nor is an operation
whose success response is not JSON (an icon's content). A tool's name is the operation's name;
its description is the endpoint's summary and description; its `inputSchema` is a JSON Schema
object with the path parameters and query parameters as top-level properties and the request
body, when there is one, as the property `body`, all with the schemas of the contract, required
where the contract requires them. Its annotations SHALL be `readOnlyHint` for a read operation
(`GET`, or one declared read-only), `destructiveHint` for `DELETE`, `idempotentHint` for `GET`,
`PUT` and `DELETE`, and `title`. A read-only token SHALL list only the read tools. Every wallet
operation SHALL have a non-empty summary and description.

#### Scenario: Read-write token lists every wallet operation
- **WHEN** a client with a read-write token lists tools
- **THEN** the list has exactly the wallet-level operations of the contract, `createEntry` among them with `body` required, and no `listUsers`, `createGlobalAsset`, `signIn`, `enterWallet` or `getIconContent`

#### Scenario: Read-only token lists only reads
- **WHEN** a client with a read-only token lists tools
- **THEN** `listEntries` is listed with `readOnlyHint` true and `createEntry` and `deleteEntry` are not

#### Scenario: The schema follows the contract
- **WHEN** a client reads the tool `getEntry`
- **THEN** its input schema requires `entryId` as an id and has no `body`

#### Scenario: Every operation is documented
- **WHEN** the contract is checked
- **THEN** each wallet operation has a summary and a description (a test fails otherwise)

### Requirement: Calling a tool
On `/api/mcp`, `tools/call` SHALL run the operation through the API's own route, in-process, as the token's
user in the token's wallet: the arguments become the path, query and JSON body of the request,
which passes the same validation, wallet middleware, services and RLS as an API request. A
successful call SHALL return the response JSON as text content and, when it is a JSON object, as
`structuredContent`; a `204` returns the text `OK`. A declared or validation error SHALL return a
result with `isError` true and the error body `{ error, message, details }` as text. Calling an
unknown tool, or a write tool with a read-only token, SHALL return JSON-RPC error `-32602`
naming the tool. Arguments that do not match the input schema produce the API's own
`ValidationFailed` or `InvalidRequest` as a tool error. An unexpected failure returns a tool error
`InternalError` with the request id and is logged.

#### Scenario: Reading the ledger
- **WHEN** a client calls `listEntries` with `{ "limit": 10 }`
- **THEN** the result is the same page of entries the API returns for that wallet

#### Scenario: Recording an entry
- **WHEN** a client with a read-write token calls `createSimpleEntry` with a valid spending
- **THEN** the entry is created as by the API, its view is the `structuredContent`, and its `updatedBy` is the token's user

#### Scenario: A typed error is a tool error
- **WHEN** a client calls `getEntry` with an unknown id
- **THEN** the result has `isError` true and the body of `EntryNotFound`

#### Scenario: Read-only token cannot write
- **WHEN** a client with a read-only token calls `createEntry`
- **THEN** the response is JSON-RPC error `-32602` and nothing is written

#### Scenario: Isolation
- **WHEN** a client with a token for wallet A calls `getEntry` with the id of an entry of wallet B
- **THEN** the result is a tool error `EntryNotFound`

#### Scenario: Secrets stay out of logs
- **WHEN** a tool is called
- **THEN** the access log records the MCP request and the internal operation with the tool's name and status, and no line contains the token's secret

### Requirement: Admin MCP endpoint
The server SHALL serve the same protocol at `POST /api/admin/mcp` for access tokens with the target `Admin`: the
same versions, methods, statuses, `Origin` check and stateless JSON as `/api/mcp`, and outside the OpenAPI
contract too. `initialize` SHALL return the server name `walletstate-admin` and instructions about the global data:
it belongs to no wallet and every wallet reads it, prices and amounts are decimal strings, ids come from the list
operations.

#### Scenario: Admin handshake
- **WHEN** a client sends `initialize` with an administrator's `Admin` token to `/api/admin/mcp`
- **THEN** the result has the server name `walletstate-admin`, the `tools` capability and instructions that say a change reaches every wallet

#### Scenario: A wallet token on the admin endpoint
- **WHEN** a client calls `/api/admin/mcp` with a `Wallet` token, even one of an administrator
- **THEN** the response is `401` with `InvalidToken`, and the token's `lastUsedAt` does not change

#### Scenario: An admin token on the wallet endpoint
- **WHEN** a client calls `/api/mcp` with an `Admin` token
- **THEN** the response is `401` with `InvalidToken`

#### Scenario: Foreign origin on the admin endpoint
- **WHEN** a request to `/api/admin/mcp` carries `Origin: https://evil.example` to a server on another host
- **THEN** the response is `403` and nothing is executed

### Requirement: Tools from the admin operations
On `/api/admin/mcp`, `tools/list` SHALL list one tool per admin operation of the API contract that answers with JSON
and is not declared as kept out of MCP, and no operation of another level. Names, descriptions, input schemas and
annotations follow the rules of the wallet tools, and a read-only token SHALL list only the read tools. Every admin
tool SHALL have a non-empty summary and description.

#### Scenario: Read-write token lists the admin tools
- **WHEN** a client with a read-write `Admin` token lists tools
- **THEN** the list has exactly the operations on global assets, market prices, price jobs, global bond terms, global distributions and global icons, `createGlobalAsset` and `startPriceRun` among them, and no `createEntry` or `createAsset`

#### Scenario: Read-only admin token lists only reads
- **WHEN** a client with a read-only `Admin` token lists tools
- **THEN** `listGlobalAssets` and `listMarketPrices` are listed with `readOnlyHint` true, and `createMarketPrice` and `deleteMarketPrice` are not listed

#### Scenario: Every admin tool is documented
- **WHEN** the contract is checked
- **THEN** each admin tool has a summary and a description (a test fails otherwise)

### Requirement: Operations kept out of MCP
An operation SHALL be able to declare in the contract that it is never an MCP tool. `listUsers`, `setUserRole` and
`setUserPassword` SHALL declare it. A check of the contract SHALL name every admin tool and every operation kept out, so
that a new admin operation becomes a tool only by a decision.

#### Scenario: User administration is not a tool
- **WHEN** a client with a read-write `Admin` token lists tools, or calls `setUserRole` or `setUserPassword`
- **THEN** none of the three is listed, the call is JSON-RPC error `-32602`, and no user changes

#### Scenario: A new admin operation needs a decision
- **WHEN** an admin operation is added to the contract and named neither among the tools nor among those kept out
- **THEN** the check of the contract fails and names it

### Requirement: Calling an admin tool
On `/api/admin/mcp`, `tools/call` SHALL run the operation through the API's own admin route, in-process, as the
token's user and in no wallet, with the same validation, services, results and errors as an API request and the same
form of results and errors as a wallet tool. The credential of this internal call SHALL be accepted by admin routes only,
and the one of a wallet tool SHALL still be refused by them.

#### Scenario: Correcting a market price
- **WHEN** a client with a read-write `Admin` token calls `updateMarketPrice` with a valid price
- **THEN** the price changes as by the API, its view is the `structuredContent`, and a wallet that uses the asset sees the new price

#### Scenario: A typed error of an admin tool
- **WHEN** a client calls `createGlobalAsset` with an identifier that is taken
- **THEN** the result has `isError` true and the body of `AssetIdentifierTaken`

#### Scenario: Read-only admin token cannot write
- **WHEN** a client with a read-only `Admin` token calls `deleteMarketPrice`
- **THEN** the response is JSON-RPC error `-32602` and the price stays

#### Scenario: The internal credential stays on its level
- **WHEN** the credential of an admin tool call is presented to a wallet or user route, or the one of a wallet tool call to an admin route
- **THEN** the request is refused with `401`

#### Scenario: Admin secrets stay out of logs
- **WHEN** an admin tool is called
- **THEN** the access log records the MCP request and the internal operation with the tool's name and status, and no line contains the token's secret
