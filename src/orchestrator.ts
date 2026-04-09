import { LoopDetector } from "./loop-detector.js";
import { parseVerdict } from "./hook-runner.js";
import type {
  OrchestratorOptions,
  OrchestratorResult,
  HookRunnerOptions,
} from "./types.js";

interface Task {
  title: string;
  description: string;
  files: string[];
}

const SESSION_ID_RE = /"sessionID":"([^"]*)"/;
const JSON_BLOCK_RE = /\{[\s\S]*"tasks"\s*:\s*\[[\s\S]*\]\s*\}/;

export class Orchestrator {
  private opts: OrchestratorOptions;
  private loopDetector: LoopDetector;
  private sessionId = "";
  constructor(opts: OrchestratorOptions) {
    this.opts = opts;
    this.loopDetector = new LoopDetector(opts.loopThreshold);
  }

  async run(): Promise<OrchestratorResult> {
    const { logger, prompt, preamble, maxTurns } = this.opts;

    logger.banner(prompt);

    // ─── PREFLIGHT ───
    logger.stage("Preflight");
    const preflightResult = await this.runPreflight();
    if (!preflightResult.success) {
      return preflightResult;
    }

    // ─── PLANNING ───
    logger.stage("Planning");
    const tasks = await this.runPlanner(prompt);

    if (tasks.length === 0) {
      logger.status("No tasks returned by planner. Running as single task.");
      return this.runTaskLoop(prompt, prompt, preamble, maxTurns);
    }

    logger.status(`Plan: ${tasks.length} task(s)`);
    for (let i = 0; i < tasks.length; i++) {
      logger.status(`  ${i + 1}. ${tasks[i].title} (${tasks[i].files.join(", ")})`);
    }

    // ─── EXECUTE TASKS ───
    let totalTurns = 0;
    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      logger.stage(`Task ${i + 1}/${tasks.length}: ${task.title}`);

      const taskPrompt =
        `OVERALL GOAL: ${prompt}\n\n` +
        `CURRENT TASK (${i + 1}/${tasks.length}): ${task.title}\n` +
        `${task.description}\n` +
        `Files to modify: ${task.files.join(", ")}`;

      const turnsForTask = Math.max(10, Math.floor(maxTurns / tasks.length));
      const result = await this.runTaskLoop(prompt, taskPrompt, preamble, turnsForTask);
      totalTurns += result.turns;

      if (!result.success && result.reason !== "done") {
        logger.error(`Task ${i + 1} failed: ${result.reason}`);
        return { ...result, turns: totalTurns };
      }
    }

    // ─── FINALIZE ───
    logger.stage("Finalize");
    logger.status("All tasks complete.");
    return { success: true, turns: totalTurns, reason: "done" };
  }

  private async runTaskLoop(
    originalPrompt: string,
    taskPrompt: string,
    preamble: string,
    maxTurns: number,
  ): Promise<OrchestratorResult> {
    const { logger } = this.opts;
    this.loopDetector.reset();

    // --- Initial worker call ---
    const initialMessage = `${preamble}\n\nTASK: ${taskPrompt}`;
    let workerOutput = await this.runWorker(initialMessage);
    logger.output(workerOutput);

    // --- Turn loop ---
    for (let turn = 1; turn <= maxTurns; turn++) {
      // Record and check for loops
      this.loopDetector.record(workerOutput);
      if (this.loopDetector.isLooping()) {
        logger.blank();
        logger.turn(turn, `Loop detected (${this.opts.loopThreshold}x identical output). Redirecting.`);
        const redirectMessage = `${preamble}\n\nYou are stuck in a loop repeating the same action. Stop what you are doing and try a completely different approach to solve the issue.`;
        workerOutput = await this.runWorker(redirectMessage);
        logger.output(workerOutput);
        continue;
      }

      logger.blank();
      logger.turn(turn, "Verifying...");

      // --- Verify ---
      const verifyHook = this.opts.hookResolver("verify");
      const verifyResult = await this.opts.hookRunner(verifyHook, [this.opts.dir], {
        env: { LUMBERGH_INITIAL_BRANCH: "main" },
      });

      let verdict;
      try {
        verdict = parseVerdict(verifyResult.stdout);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        logger.error(msg);
        return { success: false, turns: turn, reason: "error", error: msg };
      }

      logger.status(`Verdict: ${verdict.status === "done" ? "DONE" : `FOLLOWUP:${verdict.instruction}`}`);

      if (verdict.status === "done") {
        // --- Solution check: ask the worker what it changed, compare to git ---
        const mismatch = await this.checkSolution(originalPrompt);
        if (mismatch) {
          logger.status(`Solution check failed: ${mismatch}`);
          logger.blank();
          const fixMessage = `${preamble}\n\nORIGINAL TASK: ${taskPrompt}\nNEXT STEP: ${mismatch}`;
          workerOutput = await this.runWorker(fixMessage);
          logger.output(workerOutput);
          continue;
        }
        logger.status("Task complete.");
        return { success: true, turns: turn, reason: "done" };
      }

      // --- Followup ---
      logger.status(`Followup: ${verdict.instruction}`);
      logger.blank();

      const followupMessage = `${preamble}\n\nORIGINAL TASK: ${taskPrompt}\nNEXT STEP: ${verdict.instruction}`;
      workerOutput = await this.runWorker(followupMessage);
      logger.output(workerOutput);
    }

    logger.status(`Max turns (${maxTurns}) reached.`);
    return { success: false, turns: maxTurns, reason: "max_turns" };
  }

  private async runPlanner(prompt: string): Promise<Task[]> {
    const { logger } = this.opts;
    const plannerHook = this.opts.hookResolver("planner");
    const result = await this.opts.hookRunner(plannerHook, [
      this.opts.dir,
      prompt,
    ]);

    if (result.exitCode !== 0) {
      logger.status("Planner failed, falling back to single task.");
      return [];
    }

    // Extract text from JSON output (opencode --format json wraps in events)
    const TEXT_RE = /"text":"((?:[^"\\]|\\.)*)"/g;
    const textParts: string[] = [];
    for (const match of result.stdout.matchAll(TEXT_RE)) {
      textParts.push(match[1]);
    }
    const fullText = textParts.join("")
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "\t")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");

    // Strip markdown code fences if present
    const stripped = fullText.replace(/```(?:json)?\s*/g, "").replace(/```/g, "");

    // Find the JSON block with the tasks array
    const jsonMatch = stripped.match(JSON_BLOCK_RE);
    if (!jsonMatch) {
      logger.status("Could not parse plan, falling back to single task.");
      return [];
    }

    try {
      const plan = JSON.parse(jsonMatch[0]);
      if (!Array.isArray(plan.tasks) || plan.tasks.length === 0) {
        return [];
      }
      return plan.tasks.map((t: Record<string, unknown>) => ({
        title: String(t.title ?? ""),
        description: String(t.description ?? ""),
        files: Array.isArray(t.files) ? t.files.map(String) : [],
      }));
    } catch {
      logger.status("Could not parse plan JSON, falling back to single task.");
      return [];
    }
  }

  private async runPreflight(): Promise<OrchestratorResult> {
    const { logger } = this.opts;
    const preflightHook = this.opts.hookResolver("preflight");
    const result = await this.opts.hookRunner(preflightHook, [
      this.opts.dir,
      this.opts.prompt,
    ]);

    if (result.exitCode !== 0) {
      const errorMsg = (result.stdout + result.stderr).trim();
      logger.error(errorMsg);
      return {
        success: false,
        turns: 0,
        reason: "preflight_failed",
        error: errorMsg,
      };
    }

    logger.output(result.stdout);
    return { success: true, turns: 0, reason: "done" };
  }

  private async checkSolution(prompt: string): Promise<string | null> {
    const { logger } = this.opts;

    // 1. Get actual changed files from git
    const diffResult = await this.opts.hookRunner("/usr/bin/git", [
      "-C", this.opts.dir,
      "diff", "--name-only", "main..HEAD",
    ]);
    if (diffResult.exitCode !== 0) {
      logger.status("Solution check: skipped (git diff failed).");
      return null;
    }
    const changedFiles = diffResult.stdout
      .trim()
      .split("\n")
      .filter((f) => f.length > 0);

    if (changedFiles.length === 0) {
      return "There are no file changes in your commits. You need to actually implement the fix and commit it.";
    }

    // 2. Filter out config-only changes
    const appFiles = changedFiles.filter((f) => !f.startsWith(".lumbergh/"));
    if (appFiles.length === 0) {
      return "Your commits only contain .lumbergh/ config files, not application code. Actually implement the fix for the issue.";
    }

    // 3. Ask the worker to describe what it changed
    logger.status("Solution check: asking worker to describe changes...");
    const describeMessage =
      `Describe the solution you implemented for this task: ${prompt}\n\n` +
      `List every file you modified and what you changed in each. ` +
      `Format your response as one line per file: filepath: description of change\n` +
      `Only list files you actually modified. Do not include any other text.`;
    const descOutput = await this.runWorker(describeMessage);

    // 4. Extract file paths from the worker's description
    const TEXT_RE = /"text":"((?:[^"\\]|\\.)*)"/g;
    const textParts: string[] = [];
    for (const match of descOutput.matchAll(TEXT_RE)) {
      textParts.push(match[1]);
    }
    const description = textParts.join("\n");

    // 5. Check that described files appear in the actual diff
    const describedFiles = appFiles.filter((f) =>
      description.includes(f) || description.includes(f.split("/").pop()!)
    );

    if (describedFiles.length === 0) {
      return (
        `None of the files in your git diff (${appFiles.join(", ")}) ` +
        `were mentioned in your solution description. ` +
        `Either you didn't implement the fix or you committed the wrong files. ` +
        `Check your work and try again.`
      );
    }

    logger.status(`Solution check passed: ${describedFiles.length} file(s) verified.`);
    return null;
  }

  private async runWorker(message: string): Promise<string> {
    const workerHook = this.opts.hookResolver("worker");
    const env: Record<string, string> = {};
    if (this.sessionId) {
      env.LUMBERGH_SESSION_ID = this.sessionId;
    }

    const result = await this.opts.hookRunner(workerHook, [this.opts.dir, message], {
      env,
    });

    // Extract session ID from output
    const match = result.stdout.match(SESSION_ID_RE);
    if (match) {
      this.sessionId = match[1];
    }

    return result.stdout;
  }
}
