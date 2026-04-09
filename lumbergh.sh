#!/usr/bin/env bash
# micromanager.sh — agentic wrapper for opencode
# Runs a task, verifies completion with concrete checks, loops until done.
set -euo pipefail

MAX_TURNS=20
DIR="${1:?Usage: ./micromanager.sh ~/projects/myapp \"Solve Github issue 29\"}"
USER_PROMPT="${2:?Usage: ./micromanager.sh ~/projects/myapp \"Solve Github issue 29\"}"

PREAMBLE="RULES: Act immediately, no confirmation needed. Do not run ls on large dirs. Do not summarize or ask how to help. Tests already pass — only rerun after your changes. Finish by: 1) create feature branch, 2) commit, 3) push, 4) create PR referencing the issue. Do NOT close the issue."

TURN=0
SESSION_ID=""
LOOP_THRESHOLD=3
PREV_HASHES=()
INITIAL_BRANCH=""

# Run the worker (does the actual coding)
run_worker() {
  local msg="$1"
  local args=(run --dir "$DIR" --format json --dangerously-skip-permissions)
  if [[ -n "$SESSION_ID" ]]; then
    args+=(--session "$SESSION_ID")
  fi
  args+=("$msg")
  opencode "${args[@]}" 2>&1
}

# Extract session ID from opencode json output
extract_session_id() {
  grep -o '"sessionID":"[^"]*"' <<< "$1" | head -1 | cut -d'"' -f4 || true
}

# Loop detection
content_hash() {
  echo "$1" | md5 -q
}

is_looping() {
  local count=${#PREV_HASHES[@]}
  (( count < LOOP_THRESHOLD )) && return 1
  local latest="${PREV_HASHES[$((count-1))]}"
  local matches=0
  for (( i=count-LOOP_THRESHOLD; i<count; i++ )); do
    [[ "$latest" == "${PREV_HASHES[$i]}" ]] && ((matches++))
  done
  (( matches >= LOOP_THRESHOLD ))
}

# Concrete verifier: checks git state and gh PRs
verify() {
  local missing=()

  # 1. On a feature branch?
  local branch
  branch=$(git -C "$DIR" branch --show-current 2>/dev/null || true)
  if [[ "$branch" == "$INITIAL_BRANCH" || -z "$branch" ]]; then
    missing+=("Create a feature branch. You are still on '$INITIAL_BRANCH'.")
  fi

  # 2. Code changes committed?
  local dirty
  dirty=$(git -C "$DIR" status --porcelain -uno 2>/dev/null || true)
  if [[ -n "$dirty" ]]; then
    missing+=("Stage and commit your changes using git. Then push the branch to GitHub.")
  fi

  # 3. New commits on this branch vs initial branch?
  if [[ "$branch" != "$INITIAL_BRANCH" && -n "$branch" ]]; then
    local ahead
    ahead=$(git -C "$DIR" rev-list --count "${INITIAL_BRANCH}..HEAD" 2>/dev/null || echo "0")
    if (( ahead == 0 )); then
      missing+=("Stage and commit your changes using git. Then push the branch to GitHub.")
    fi
  fi

  # 4. PR exists for this branch?
  if [[ "$branch" != "$INITIAL_BRANCH" && -n "$branch" ]]; then
    local pr_count
    pr_count=$(gh pr list --repo "$(git -C "$DIR" remote get-url origin 2>/dev/null)" --head "$branch" --json number --jq 'length' 2>/dev/null || echo "0")
    if (( pr_count == 0 )); then
      missing+=("Create a pull request using the gh CLI tool for branch '$branch' that references the issue.")
    fi
  fi

  if (( ${#missing[@]} == 0 )); then
    echo "DONE"
  else
    # Return the first missing step as the followup
    echo "FOLLOWUP:${missing[0]}"
  fi
}

# --- Pre-flight checks ---
echo "=== micromanager: ${USER_PROMPT} ==="

# Ensure we're on main and up to date
CURRENT_BRANCH=$(git -C "$DIR" branch --show-current 2>/dev/null || echo "main")
if [[ "$CURRENT_BRANCH" != "main" ]]; then
  echo "--- ERROR: Not on main (on '$CURRENT_BRANCH'). Switch to main before running."
  exit 1
fi

DIRTY=$(git -C "$DIR" status --porcelain 2>/dev/null || true)
if [[ -n "$DIRTY" ]]; then
  echo "--- ERROR: Dirty working tree. Clean up before running:"
  git -C "$DIR" status --short
  exit 1
fi

echo "--- Pulling latest from main..."
git -C "$DIR" pull --ff-only 2>&1 || { echo "--- ERROR: Failed to pull. Resolve manually."; exit 1; }

# Check for existing PRs that reference this issue
ISSUE_NUM=$(echo "$USER_PROMPT" | grep -oE '[0-9]+' | head -1 || true)
if [[ -n "$ISSUE_NUM" ]]; then
  EXISTING_PRS=$(cd "$DIR" && {
    gh pr list --search "$ISSUE_NUM" --state open --json number,title,url --jq '.[] | "#\(.number) \(.title) \(.url)"' 2>/dev/null
    gh pr list --head "fix/issue-$ISSUE_NUM" --state open --json number,title,url --jq '.[] | "#\(.number) \(.title) \(.url)"' 2>/dev/null
  } | sort -u || true)
  if [[ -n "$EXISTING_PRS" ]]; then
    echo "--- ERROR: Open PR(s) already reference issue $ISSUE_NUM:"
    echo "$EXISTING_PRS"
    echo "--- Close or merge existing PRs before starting new work."
    exit 1
  fi
fi

echo "--- Running tests..."
if ! (cd "$DIR" && npm test 2>&1); then
  echo "--- ERROR: npm tests fail on main. Fix tests before running the agent."
  exit 1
fi
echo "--- Tests pass."

INITIAL_BRANCH="main"
echo "--- Base branch: $INITIAL_BRANCH"
echo ""

WORKER_OUTPUT=$(run_worker "${PREAMBLE}

TASK: ${USER_PROMPT}")
echo "$WORKER_OUTPUT"

# Grab session ID so we can continue the worker session
SID=$(extract_session_id "$WORKER_OUTPUT")
if [[ -n "$SID" ]]; then
  SESSION_ID="$SID"
  echo ""
  echo "--- Worker session: $SESSION_ID"
fi

while (( TURN < MAX_TURNS )); do
  ((TURN++))

  # Fast loop check
  PREV_HASHES+=("$(content_hash "$WORKER_OUTPUT")")
  if is_looping; then
    echo ""
    echo "--- [turn ${TURN}] Loop detected (${LOOP_THRESHOLD}x identical output). Redirecting."
    WORKER_OUTPUT=$(run_worker "${PREAMBLE}

You are stuck in a loop repeating the same action. Stop what you are doing and try a completely different approach to solve the issue.")
    echo "$WORKER_OUTPUT"
    continue
  fi

  echo ""
  echo "--- [turn ${TURN}] Verifying..."

  VERDICT=$(verify)

  echo "--- Verdict: $VERDICT"

  if [[ "$VERDICT" == "DONE" ]]; then
    echo "--- Task complete."
    break
  fi

  # Extract the followup instruction
  FOLLOWUP="${VERDICT#FOLLOWUP:}"
  echo "--- Followup: $FOLLOWUP"
  echo ""

  WORKER_OUTPUT=$(run_worker "${PREAMBLE}

ORIGINAL TASK: ${USER_PROMPT}
NEXT STEP: ${FOLLOWUP}")
  echo "$WORKER_OUTPUT"
done

(( TURN >= MAX_TURNS )) && echo "--- Max turns ($MAX_TURNS) reached."
echo ""
echo "=== micromanager finished ==="
