---
paths: ["server/**", "tools/codegen/**", "build.sbt", "project/**"]
---

# Server code

Before writing server code, read `openspec/project/architecture/coding-rules.md`; it is
the source of truth for how server code is written. The `users` and `wallets` modules and
their tests are the reference implementation. If code and the rules disagree, the rules
change first, in the same pull request.
