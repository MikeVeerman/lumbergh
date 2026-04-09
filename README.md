# Lumbergh

**A micromanager for local coding agents.**

Yeah, if you could just go ahead and create that feature branch, that'd be great.

---

## The Problem

If you've tried running a local LLM as a coding agent on consumer hardware, you've probably seen this:

```
Agent: "I will tackle TaskPlanner.php next"
You:   "OK, do that then..."
Agent: "Do you want me to modify that file?"
You:   "Yes!"
Agent: *finally does a bit of coding*
```

Or this:

```
Agent: "Actually, I'll try ls -la /."
Agent: "Actually, I'll try ls -la /."
Agent: "Actually, I'll try ls -la /."
Agent: "Actually, I'll try ls -la /."
```

Local models like Gemma 4 26B are *frustratingly close* to being useful coding agents. They can read GitHub issues, create feature branches, break tasks into steps, and write decent code. But they have two crippling habits:

1. **They need constant handholding.** They narrate what they're about to do, then stop and wait for permission.
2. **They get stuck in loops.** Same action, same output, over and over.

Lumbergh is an outer agent that wraps [opencode](https://github.com/opencode-ai/opencode) and manages these quirks automatically. It's a micromanager — and that's the point.

## How It Works

Lumbergh runs your local coding agent through a loop:

```
                    +------------------+
                    |   Pre-flight     |
                    |  (git, tests,    |
                    |   existing PRs)  |
                    +--------+---------+
                             |
                             v
                    +------------------+
              +---->|   Worker (LLM)   |
              |     |  via opencode    |
              |     +--------+---------+
              |              |
              |              v
              |     +------------------+
              |     |   Loop detect    |
              |     | (hash compare)   |
              |     +--------+---------+
              |              |
              |              v
              |     +------------------+
              |     |    Verifier      |
              |     | (git/gh checks)  |
              |     +--------+---------+
              |              |
              |         DONE? -----> exit
              |              |
              |           FOLLOWUP
              |              |
              +--------------+
```

### Pre-flight

Before any LLM inference happens, Lumbergh checks:

- **On main?** Fails if you're on a feature branch.
- **Clean tree?** Fails if there are uncommitted changes.
- **Up to date?** Pulls latest with `--ff-only`.
- **Existing PRs?** Fails if there's already an open PR for this issue.
- **Tests pass?** Runs `npm test`. Fails if tests are broken.

These checks are instant and save minutes of wasted inference when something is wrong.

### Worker

The worker is opencode running your local model. Lumbergh sends it a task with a short preamble:

```
RULES: Act immediately, no confirmation needed. Do not run ls on large dirs.
Do not summarize or ask how to help. Tests already pass — only rerun after
your changes. Finish by: 1) create feature branch, 2) commit, 3) push,
4) create PR referencing the issue. Do NOT close the issue.

TASK: Solve Github issue 29
```

Session IDs are tracked so followup turns continue the same conversation.

### Loop Detection

After each worker turn, Lumbergh hashes the output and compares it to the last N outputs. If 3 consecutive outputs are identical, it interrupts the worker and forces a different approach.

### Verifier

This is the key insight: **don't use an LLM to verify LLM work.** We tried it. The verifier LLM went off-script every time — instead of outputting "DONE" or "FOLLOWUP", it started writing code, explaining database migrations, or continuing the worker's train of thought.

Instead, Lumbergh uses concrete git/GitHub checks:

1. **On a feature branch?** `git branch --show-current`
2. **Changes committed?** `git status --porcelain -uno`
3. **New commits?** `git rev-list --count main..HEAD`
4. **PR created?** `gh pr list --head <branch>`

Each missing step becomes a specific followup instruction sent back to the worker. The verifier is instant, deterministic, and never hallucinates.

## Results

Tested on a Mac Mini M4 with 24GB, running Gemma 4 26B (16K context) via Ollama + opencode.

| Issue | Description | Turns | Result |
|-------|-------------|-------|--------|
| #19 | Prevent Google indexing | 4 | PR created. Clean one-liner: `<meta name="robots">` tag. |
| #29 | N+1 Query in PlanService | 4 | PR created. Correct eager loading fix. |
| #30 | IDOR/Auth risk in PlanService | 2 | PR created. Right direction, incomplete (auth check is opt-in). |

Issue #19 and #29 were fully autonomous — zero human intervention from "Solve Github issue X" to an open PR. Issue #30 produced a PR that needed human review feedback, which is expected for a security fix from a 26B model.

## Findings

Things we learned building this:

### 1. Pre-flight checks save everything

Running tests, checking git state, and detecting existing PRs *before* any LLM call prevents the most expensive failures. A broken test suite will send the agent on a 20-minute detour trying to fix SQLite configurations. A 0.3-second `npm test` catches it instantly.

### 2. Concrete verification beats LLM verification

We tried using the same local model as a verifier ("is this task done?"). It failed every time:
- It ignored structured output instructions
- It started writing code instead of evaluating
- Its thinking tokens leaked into the output
- It took minutes for each verification call

Git and GitHub CLI checks are instant, deterministic, and actually reliable.

### 3. The preamble matters more than you'd think

Small models are sensitive to instruction phrasing. Key discoveries:
- **"Act immediately"** reduces the "shall I proceed?" loop significantly
- **"Tests already pass"** prevents the agent from re-running tests obsessively
- **"Do not run ls on large dirs"** prevents `node_modules` from nuking the context window
- Shorter preambles work better than longer ones — the model has limited attention

### 4. Session continuation is critical

Without `--session`, each followup turn starts fresh. The model has no memory of what files it read or what changes it made. It responds with "I understand. Please provide the task." — useless. With session continuation, it picks up right where it left off.

### 5. Argument ordering matters

`opencode run "message" --format json` treats `--format json` as part of the message. `opencode run --format json "message"` treats it as a flag. This bug cost hours of debugging — the agent appeared to work but was actually receiving its own flags as prompt text.

### 6. The model will do anything except git commit

Gemma 4 will happily read issues, create branches, edit files, and run tests. But asking it to `git add && git commit` requires multiple nudge cycles. The followup instruction needs to be specific: "Stage and commit your changes using git. Then push the branch to GitHub."

### 7. Picking up mid-task is a feature

If a previous run created a branch and made edits but crashed before the PR, Lumbergh picks up where it left off. The verifier just checks what's missing and nudges from there.

## Usage

```bash
./lumbergh.sh ~/projects/myapp "Solve Github issue 42"
```

Requirements:
- [opencode](https://github.com/opencode-ai/opencode) installed and configured
- [Ollama](https://ollama.ai) running with a model (tested with gemma4:26b-16k)
- `gh` CLI authenticated
- `npm test` working in your project

## What's Next

The bash prototype works. A TypeScript rewrite is planned to support:

- Configurable test commands
- Multiple verification strategies
- Better output parsing and progress reporting
- Support for other agentic CLIs beyond opencode

## The Name

> *"Yeah, if you could just go ahead and make sure you put the new cover sheet on your TPS reports, that'd be great."*

Bill Lumbergh from Office Space is the ultimate micromanager. This tool does the same thing to your local LLM — hovering over its shoulder, checking its work, and nudging it forward when it zones out. The LLM does the coding. Lumbergh makes sure it actually finishes.
