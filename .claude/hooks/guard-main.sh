#!/usr/bin/env bash
# PreToolUse (Bash): main moves only through pull requests, so no commits on main and no pushes to it.
# It reads the command text, so a command that merely mentions such a push (in a string) is blocked too.
set -euo pipefail

input=$(cat)
command=$(jq -r '.tool_input.command // ""' <<<"$input")
cwd=$(jq -r '.cwd // ""' <<<"$input")

[[ "$command" =~ git[[:space:]]+(commit|push) ]] || exit 0

branch=$(git -C "${cwd:-.}" branch --show-current 2>/dev/null || true)

deny() {
  echo "Blocked: $1 main moves only through pull requests; work on a branch named after the change." >&2
  exit 2
}

if [[ "$command" =~ git[[:space:]]+commit ]] && [[ "$branch" == "main" ]]; then
  deny "committing on main."
fi

if [[ "$command" =~ git[[:space:]]+push ]]; then
  # The push part of the command, up to the next shell separator.
  push="${command##*git push}"
  push="${push%%[$'\n';&|]*}"
  for arg in $push; do
    case "$arg" in
      main | refs/heads/main | *:main | *:refs/heads/main | +main) deny "pushing to main." ;;
    esac
  done
  # A bare push (no branch named) from main pushes main.
  named=""
  for arg in $push; do
    [[ "$arg" == -* || "$arg" == "origin" ]] || named="$arg"
  done
  if [[ -z "$named" ]] && [[ "$branch" == "main" ]]; then
    deny "pushing from main."
  fi
fi
exit 0
