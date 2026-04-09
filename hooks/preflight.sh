#!/usr/bin/env bash
# Default preflight hook for Lumbergh
# Args: $1 = project directory, $2 = user prompt
set -euo pipefail

DIR="${1:?preflight.sh requires project directory as first argument}"
USER_PROMPT="${2:-}"

CURRENT_BRANCH=$(git -C "$DIR" branch --show-current 2>/dev/null || echo "main")

if [[ "$CURRENT_BRANCH" == "main" ]]; then
  # Starting fresh from main
  # Must have clean working tree
  DIRTY=$(git -C "$DIR" status --porcelain 2>/dev/null || true)
  if [[ -n "$DIRTY" ]]; then
    echo "Dirty working tree. Clean up before running:"
    git -C "$DIR" status --short
    exit 1
  fi

  # Pull latest
  echo "Pulling latest from main..."
  git -C "$DIR" pull --ff-only 2>&1 || { echo "Failed to pull. Resolve manually."; exit 1; }

  # Check for existing PRs that reference this issue
  ISSUE_NUM=$(echo "$USER_PROMPT" | grep -oE '[0-9]+' | head -1 || true)
  if [[ -n "$ISSUE_NUM" ]]; then
    EXISTING_PRS=$(cd "$DIR" && {
      gh pr list --search "$ISSUE_NUM" --state open --json number,title,url --jq '.[] | "#\(.number) \(.title) \(.url)"' 2>/dev/null
      gh pr list --head "fix/issue-$ISSUE_NUM" --state open --json number,title,url --jq '.[] | "#\(.number) \(.title) \(.url)"' 2>/dev/null
    } | sort -u || true)
    if [[ -n "$EXISTING_PRS" ]]; then
      echo "Open PR(s) already reference issue $ISSUE_NUM:"
      echo "$EXISTING_PRS"
      echo "Close or merge existing PRs before starting new work."
      exit 1
    fi
  fi

  # Run tests
  echo "Running tests..."
  if ! (cd "$DIR" && npm test 2>&1); then
    echo "Tests fail on main. Fix tests before running the agent."
    exit 1
  fi
  echo "Tests pass."
else
  # Resuming on a feature branch
  echo "Resuming on feature branch '$CURRENT_BRANCH'."
fi
