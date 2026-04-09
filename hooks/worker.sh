#!/usr/bin/env bash
# Default worker hook for Lumbergh (opencode)
# Args: $1 = project directory, $2 = message
# Env:  LUMBERGH_SESSION_ID = session ID for continuity (optional)
set -euo pipefail

DIR="${1:?worker.sh requires project directory as first argument}"
MSG="${2:?worker.sh requires message as second argument}"

args=(run --dir "$DIR" --format json --dangerously-skip-permissions)

if [[ -n "${LUMBERGH_SESSION_ID:-}" ]]; then
  args+=(--session "$LUMBERGH_SESSION_ID")
fi

args+=("$MSG")

opencode "${args[@]}" </dev/null 2>&1
