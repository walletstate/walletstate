---
paths: ["web/**", "design/**"]
---

# Web and design code

Before writing web code, read `openspec/project/architecture/web-coding-rules.md`; it is
the source of truth for how web code is written. Styles come only from `design/`, terms
and tone from `design/glossary.md`. `web/src/app/features/{auth,wallets}` are the
reference implementation. If code and the rules disagree, the rules change first, in the
same pull request.
