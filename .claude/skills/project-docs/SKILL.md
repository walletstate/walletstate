---
name: project-docs
description: Author and maintain WalletState's durable governance docs under openspec/project/ — the constitution, product overview, and architecture docs (domain model, coding rules for server and web, tech stack, monorepo structure). Use when amending the constitution, updating product-overview.md, changing an entity/field/endpoint/invariant in the domain model, or changing how code is written; the /change flow uses it in its finish stage. Does not cover capability specs — those go through the openspec-propose skill in openspec/.
---

# Maintaining WalletState's governance docs

New capability work goes through the `openspec-propose` skill in `openspec/` (see
`.agents/skills/openspec-*`). This skill only maintains the durable,
cross-cutting docs at `openspec/project/` — they aren't capabilities and don't
fit OpenSpec's per-capability spec format:

- `openspec/project/constitution.md` — non-negotiable principles
- `openspec/project/product-overview.md` — vision, personas, scope, glossary
- `openspec/project/architecture/{domain-model,coding-rules,web-coding-rules,tech-stack,monorepo-structure}.md`

## Amending the constitution

1. Edit `openspec/project/constitution.md`.
2. Bump its version per the semver rule in its own "Amending this constitution"
   section (patch: wording/clarification; minor: new principle or
   materially expanded guidance; major: redefining or removing a principle).
3. Reconcile any doc that relied on the old wording — check
   `openspec/config.yaml`'s `rules:` (which paraphrase constitution
   principles), any `openspec/specs/**` capability that cites the
   changed principle by numeral, and any in-flight `openspec/changes/**`
   proposal or design that relies on it.

## Updating product-overview.md or architecture docs

1. Edit the file directly.
2. If you changed an entity, field, relationship, invariant, or the Postgres
   data model in `domain-model.md`, check whether any
   `openspec/specs/**` capability or in-flight `openspec/changes/**` change
   references the changed shape and needs a matching update.
3. If you changed module ownership or boundaries in `monorepo-structure.md` or
   the domain model's Module ownership table, check `constitution.md` §XI
   stays consistent.

## Updating the coding rules

1. Edit `coding-rules.md` (server) or `web-coding-rules.md` (web) in the same pull request
   as the code that follows the new rule; the code must not contradict the rules.
2. Keep examples short and taken from the reference modules (`users`, `wallets`,
   `web/src/app/features/{auth,wallets}`); update the reference code if the rule changes
   how it should look.
3. If the rule changes what an agent in `.claude/agents/` or the `/change` skill tells
   it to do, update that file too.

## Finishing

Summarize what changed and which downstream docs you reconciled. Offer to run
`/commit` (use a `docs` type, e.g. `docs(openspec): bump constitution to v1.2.0`).
