---
name: commit
description: Stage and commit the current working-tree changes in this repo using the project's simplified Conventional Commits format. Use when the user asks to commit, "save changes", make a git commit, or invokes /commit. Covers choosing type/scope, the message format, the main-branch safety check, and the required co-author trailer. Does not push unless explicitly asked.
---

# Commit changes

Commit all current changes to the repository following the conventions below.

## Commit message format

Use Conventional Commits (simplified):

```
<type>(<scope>): <description>

[optional body]

Co-Authored-By: <the model trailer this session gives for commits>
```

**Types:**
- `feat` — new feature or capability
- `fix` — bug fix
- `refactor` — restructuring without behaviour change
- `test` — adding or changing tests only
- `docs` — documentation and specifications: READMEs, `openspec/` (proposals, specs,
  archives, governance docs and coding rules), design snapshots and their READMEs
- `style` — formatting only
- `chore` — tooling, dependencies, build config (sbt, npm, Docker), Claude setup (`.claude/`)
- `ci` — CI/CD workflow changes

**Scope** (optional): the area changed — `server`, `web`, `design`, `openspec`, `codegen`,
`tools`, `docker`, `ci`. Leave it out when a commit spans several areas as one change.

**Rules:**
- Description in imperative mood, lowercase, no period: "add x", not "adds x" or "Added x"
- Keep the first line under 70 characters
- Use the body for non-obvious reasoning, not just listing what changed
- Breaking changes: append `!` after type → `feat(server)!: rename Entry.Data field`
- During `0.x`, contract/schema breaks are expected — still note them with `!` and explain in the body
- Always end the message with the `Co-Authored-By` trailer for the model in use (the session
  gives it); never copy a model name from an old commit

**Examples:**
```
docs(openspec): propose add-market-assets
feat(server): add custom assets with their own validation
fix(web): keep the username after a wrong password
docs(design): snapshot the approved assets mockups
chore(server): bump zio-http to 3.11.6
refactor(server): declare endpoint errors as a union
```

## Steps

1. Run `git status` to see all changed and untracked files.

2. Run `git diff` (and `git diff --staged` if anything is already staged) to review the full diff.

3. Check the current branch with `git branch --show-current`. If it is `main`, **stop**:
   `main` only moves through pull requests. Create a branch for the work (named after the
   OpenSpec change, e.g. `add-market-assets`) with `git switch -c <name>` and commit there.

4. Draft the commit message following the format above. Group unrelated changes into separate commits when it makes the history clearer (e.g. don't mix an `openspec` change with unrelated `server` code). A change's commits are squashed into one when its pull request merges, so commit per logical step, not per file.

5. Stage relevant files with `git add` — use specific file paths, not `git add -A` or `git add .`

6. Commit with the message (include the `Co-Authored-By` trailer).

7. Run `git status` to confirm the working tree is clean.

Do NOT push unless the user explicitly asks, or the `/change` flow has passed its final gate.
