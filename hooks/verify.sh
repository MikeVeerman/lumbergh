#!/usr/bin/env bash
# Default verify hook for Lumbergh
# Args: $1 = project directory
# Env:  LUMBERGH_INITIAL_BRANCH = the branch we started on (default: main)
# Output: "DONE" or "FOLLOWUP:<instruction>"
set -euo pipefail

DIR="${1:?verify.sh requires project directory as first argument}"
INITIAL_BRANCH="${LUMBERGH_INITIAL_BRANCH:-main}"

missing=()

# 1. On a feature branch?
branch=$(git -C "$DIR" branch --show-current 2>/dev/null || true)
if [[ "$branch" == "$INITIAL_BRANCH" || -z "$branch" ]]; then
  missing+=("Create a feature branch. You are still on '$INITIAL_BRANCH'.")
fi

# 2. Code changes committed?
dirty=$(git -C "$DIR" status --porcelain -uno 2>/dev/null || true)
if [[ -n "$dirty" ]]; then
  missing+=("Stage and commit your changes using git. Then push the branch to GitHub.")
fi

# 3. New commits on this branch vs initial branch?
if [[ "$branch" != "$INITIAL_BRANCH" && -n "$branch" ]]; then
  ahead=$(git -C "$DIR" rev-list --count "${INITIAL_BRANCH}..HEAD" 2>/dev/null || echo "0")
  if (( ahead == 0 )); then
    missing+=("Stage and commit your changes using git. Then push the branch to GitHub.")
  fi
fi

# 4. PR exists for this branch?
if [[ "$branch" != "$INITIAL_BRANCH" && -n "$branch" ]]; then
  pr_count=$(gh pr list --repo "$(git -C "$DIR" remote get-url origin 2>/dev/null)" --head "$branch" --json number --jq 'length' 2>/dev/null || echo "0")
  if (( pr_count == 0 )); then
    missing+=("Create a pull request using the gh CLI tool for branch '$branch' that references the issue.")
  fi
fi

if (( ${#missing[@]} == 0 )); then
  echo "DONE"
else
  echo "FOLLOWUP:${missing[0]}"
fi
