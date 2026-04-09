# Research

## Results

Tested on a Mac Mini M4 with 24GB, running Gemma 4 26B (16K context) via Ollama + opencode.

| Issue | Description | Turns | Result |
|-------|-------------|-------|--------|
| #19 | Prevent Google indexing | 4 | PR created. Clean one-liner: `<meta name="robots">` tag. |
| #29 | N+1 Query in PlanService | 4 | PR created. Correct eager loading fix. |
| #30 | IDOR/Auth risk in PlanService | 2 | PR created. Right direction, incomplete (auth check is opt-in). |

Issue #19 and #29 were fully autonomous -- zero human intervention from "Solve Github issue X" to an open PR. Issue #30 produced a PR that needed human review feedback, which is expected for a security fix from a 26B model.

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
- Shorter preambles work better than longer ones -- the model has limited attention

### 4. Session continuation is critical

Without `--session`, each followup turn starts fresh. The model has no memory of what files it read or what changes it made. It responds with "I understand. Please provide the task." -- useless. With session continuation, it picks up right where it left off.
