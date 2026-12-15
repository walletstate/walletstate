# mcp-server Specification

## Purpose

The MCP endpoint in the `mcp` module: `POST /api/mcp` speaks the Model Context Protocol over stateless Streamable HTTP (JSON-RPC 2.0, protocol versions 2025-06-18 and 2025-11-25) for personal access tokens; every wallet-level operation of the API is one tool generated from its endpoint declaration, with its input schema, description and read/write hints, and a call runs the API's own route in-process for the token's wallet; read-only tokens see and call only the read tools; Origin and authentication checks.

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
`tools/list` SHALL list one tool per wallet-level operation of the API contract, and only those:
user-level, admin and public operations are never tools, nor is an operation whose success
response is not JSON (an icon's content). A tool's name is the operation's name;
its description is the endpoint's summary and description; its `inputSchema` is a JSON Schema
object with the path parameters and query parameters as top-level properties and the request
body, when there is one, as the property `body`, all with the schemas of the contract, required
where the contract requires them. Its annotations SHALL be `readOnlyHint` for a read operation
(`GET`, or one declared read-only), `destructiveHint` for `DELETE`, `idempotentHint` for `GET`,
`PUT` and `DELETE`, and `title`. A read-only token SHALL list only the read tools. Every wallet
operation SHALL have a non-empty summary and description.

#### Scenario: Read-write token lists every wallet operation
- **WHEN** a client with a read-write token lists tools
- **THEN** the list has exactly the wallet-level operations of the contract, `createEntry` among them with `body` required, and no `listUsers`, `signIn`, `enterWallet` or `getIconContent`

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
`tools/call` SHALL run the operation through the API's own route, in-process, as the token's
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
