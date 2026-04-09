#!/usr/bin/env bash
# Planner hook for Lumbergh
# Args: $1 = project directory, $2 = user prompt
# Output: JSON task list to stdout
set -euo pipefail

DIR="${1:?planner.sh requires project directory as first argument}"
PROMPT="${2:?planner.sh requires prompt as second argument}"

PLAN_PROMPT="You are a planning agent. Given the following task, break it down into a numbered list of concrete implementation steps.

TASK: ${PROMPT}

Rules:
- Each step should be a single, specific code change
- List the file(s) that will be touched in each step
- Keep steps small — one logical change per step
- Do NOT include steps for creating branches, committing, pushing, or creating PRs — those are handled automatically
- Output ONLY valid JSON in this exact format, no other text:

{
  \"tasks\": [
    {\"title\": \"short title\", \"description\": \"what to do\", \"files\": [\"path/to/file.ext\"]},
  ]
}"

args=(run --dir "$DIR" --format json --dangerously-skip-permissions)
args+=("$PLAN_PROMPT")

opencode "${args[@]}" </dev/null 2>&1
