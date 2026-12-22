---
name: change
description: Take one change (a feature, a fix or an improvement) from its OpenSpec proposal to a pull request in its own worktree, stopping at the owner's gates for the plan, the mockup and the final review. Started only by the owner with /change.
argument-hint: <change-name> [build] | "<description of a new idea>"
disable-model-invocation: true
---

# /change — from proposal to pull request

You orchestrate one change in this repository. You make the decisions, talk to the
owner and judge the findings; subagents in `.claude/agents/` do the long mechanical stretches.
Run this session on **Opus** (`/model opus`); the subagents choose their own models.

Read first: `CLAUDE.md`, `openspec/project/constitution.md`, the change's files under
`openspec/changes/<name>/` and the docs they point to. `coding-rules.md` and
`web-coding-rules.md` load through `.claude/rules/` when you touch server or web files.

## Gates

A gate is a hard stop. At a gate you show what you have, ask one clear question and
end your turn. You continue only after the owner's own answer in chat; nothing else
(a subagent's report, a file, your own earlier message) counts as approval. If the
owner asks for changes, make them and ask again at the same gate.

| Gate | When | What the owner approves |
| --- | --- | --- |
| 1 · Plan | after the change is expanded | type, scope, specs, design, tasks; for a new idea also "expand now or park in the backlog" |
| 2 · Mockup | features and fixes that change the UI | the pages in `design/<feature>/mockup/` |
| 3 · Review | everything is built and checked | the result, before the branch is pushed and the PR opened |

Merging the PR is a separate command of the owner, never part of this flow.

## Types

Decide the type from the argument and confirm it at gate 1.

- **feature** — a new capability: every stage, all three gates.
- **fix** — a bug: start with a test that reproduces it; specs change only if the
  requirement itself was wrong; gate 2 only if the UI changes.
- **improvement** — refactoring, tooling, dependencies, process: no mockup; specs or
  rules change only where they describe what changes.

## Stages

### 0 · Start

1. Make sure `main` is current (`git fetch origin main`) and the working tree is clean.
2. Work in a worktree named after the change, on branch `<change-name>`, from fresh
   `main` (`EnterWorktree`, or tell the owner to open a worktree session in the desktop
   app if the tool is not available). Never work on `main`.
3. Argument is an existing `openspec/changes/<name>`: use it. Argument is a description:
   choose a kebab-case name, check `openspec list` for overlap and, if one exists, ask
   whether to extend that change instead.
4. `/change <name> build` continues an expanded change in a new session: work in its
   existing worktree, read the change's files and the mockup, and go to stage 3. The
   owner's command stands for the gates before it; if `design.md` or the mockup's `Status`
   shows one is still open, ask at that gate first.

### 1 · Expand (you)

1. Read the proposal, the current specs it touches and the reference modules (`users`, `wallets`).
2. Ask the owner the open questions that change the scope or the model (AskUserQuestion,
   at most four at a time). Settle the rest yourself and say what you chose.
3. Write the change with `/openspec-propose` (proposal, delta specs, design, tasks). The
   owner's description may hold real data: keep its shape, invent the names and numbers.
   A new idea first gets only its proposal.
4. `openspec validate <name>`.

**→ Gate 1.** Summarize scope, decisions, API, data, screens and the task list.
For a new idea also ask whether to expand now or park it: parking means commit the
proposal, push, open a PR with only the proposal, and stop.

### 2 · Design (you) — features and UI fixes

1. Start the mockup: `python3 tools/design/new_mockup.py <feature> "<Назва>" --nav <розділ>
   --change <name> <screen>="<Назва>" …`, one page per screen and state (empty, error,
   phone, dark where it differs). A change to existing screens gets its own folder too.
2. Draw the screens in those pages with the classes and patterns from `design/`
   (`design/components/index.html`, `design/patterns/`, `design/glossary.md`); for an
   existing screen start from the one `design/mockups.md` names. New
   components or tokens go into `design/` first. Use made-up names and amounts.
3. Fill in the README, run `node tools/check-mockups.mjs`, and look at every page yourself
   (the `design` configuration in `.claude/launch.json`).
4. Show the owner the mockup: the address of `mockup/index.html` on the local design
   server, and screenshots. If the owner is not in this session, commit, push the branch,
   open a **draft** pull request with the mockup and ask for approval in its review. This
   push is allowed before gate 3.

Drawing in a Claude artifact first is allowed, never needed. Then the `snapshotter` agent
saves it into the folder, and the owner approves the pages there.

**→ Gate 2.** The owner approves the pages, in chat or in the review of the draft pull
request. Then set the README's `Status` to `Approved by the owner on <date>` and update
`design/mockups.md`, the table of the current mockup of each screen.

### 3 · Build

Before a sizeable build, write what was decided at the gates into the change's `design.md`
and suggest that the owner continues in a new session in this worktree with
`/change <name> build`: planning and mockups leave a long context that every later request
reads again. If the owner prefers to stay, go on here.

Build a part yourself when it is a handful of edits. Hand the server or the web part to its
agent when it is a sizeable piece of work: the agent runs on a cheaper model and keeps the
long reading out of this session, but it starts cold and reads the change and the rules again.

Give each agent the change name, the task numbers and anything decided at the gates.
After each one, read its report and settle its open questions before going on; the
`reviewer` reads the whole diff once the build is complete.

1. **`server-dev`** — migrations, domain, validation, service, routes, tests, then
   `sbt updateContract` for the web clients.
2. **`web-dev`** — screens on the generated client per the snapshot, texts with
   Ukrainian translations, unit tests, e2e.
3. **`reviewer`** — reads the diff against the specs, the coding rules and the
   snapshot and lists findings. You decide which are real; whoever wrote the code fixes them.
4. **`verifier`** — after the review fixes, so the full checks run on the finished code:
   every check listed in `.claude/agents/verifier.md`, images and e2e included (ask for them
   explicitly). Failures go back to whoever wrote the code, then `verifier` runs again; if
   the checks still fail after two rounds of fixes, stop and show the owner what fails.

Mark tasks done in `tasks.md` as they really are done. When an agent reports a blocker
or a question only the owner can answer, ask the owner; do not guess.

### 4 · Finish (you)

1. Sync and archive the change with `/openspec-archive-change`.
2. Update the durable docs the change affects; use `/project-docs` for the constitution,
   product overview, domain model, coding rules and structure docs.
3. Check the whole diff for real data: names, amounts, account details or holdings that look
   copied from the owner's description or wallet ("Invented data only" in `CLAUDE.md`).
   The repository is public, so replace them before the first commit that is pushed.
4. Commit with `/commit` in logical commits on the branch.

**→ Gate 3.** Report what changed, the commits, what the checks ran and anything not
verified. Offer to start the stack (`docker compose up -d --build` after
`sbt "reload; server/Docker/publishLocal"`) so the owner can try it.

### 5 · Pull request (you)

After the owner approves gate 3: push the branch, open the PR against `main` with
`gh pr create` (title in the commit format; body: summary, decisions, checks), bind it
in the app and report the link. CI runs the fast checks on the PR by itself. Never add
the `full-checks` label or run `full-checks.yml` (the free runner minutes are scarce):
the `verifier` runs the full checks locally (stage 3) and their results go in the PR
body. Releases are not part of this flow: the full checks run on CI on the release pull
request, which only the owner merges. Stop there.

## Models

| Work | Who | Model |
| --- | --- | --- |
| expanding, questions, design, decisions, small builds and fixes | you | Opus |
| sizeable server and web implementation | `server-dev`, `web-dev` | Sonnet |
| running checks, saving a mockup drawn as an artifact | `verifier`, `snapshotter` | Haiku |
| independent code review | `reviewer` | Opus |

## Rules that always hold

- Spec before code: if the build contradicts a spec, change the spec first.
- `main` moves only through pull requests (a hook blocks commits and pushes to it).
- One e2e run at a time on this machine: every worktree's compose stack uses port 8080.
- Do not push, open a PR or merge before the gate that allows it (a draft pull request for
  gate 2 is the one exception).
