# Web

The WalletState single-page app: Angular 22 on the design system in `../design` and a
client generated from the server's endpoint declarations. How code is written:
`../openspec/project/architecture/web-coding-rules.md`.

| Command         | What                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------ |
| `npm start`     | Dev server on http://localhost:4200, proxying `/api` and `/version` to a server on 8081    |
| `npm run check` | Format, lint, type check and build, unit tests, check guards                               |
| `npm run e2e`   | Playwright against `docker compose` (build the images first; `E2E_KEEP=1` keeps the stack) |

`src/app/api/generated/` and `src/testing/probe-client/` are written by
`sbt updateContract` (the `codegen` sbt project); never edit them by hand.
