import { LoopDetector } from "./loop-detector.js";
import { parseVerdict } from "./hook-runner.js";
import type {
  OrchestratorOptions,
  OrchestratorResult,
  HookRunnerOptions,
} from "./types.js";

const SESSION_ID_RE = /"sessionID":"([^"]*)"/;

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

    // --- Preflight ---
    const preflightResult = await this.runPreflight();
    if (!preflightResult.success) {
      return preflightResult;
    }

    // --- Initial worker call ---
    const initialMessage = `${preamble}\n\nTASK: ${prompt}`;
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
        logger.status("Task complete.");
        return { success: true, turns: turn, reason: "done" };
      }

      // --- Followup ---
      logger.status(`Followup: ${verdict.instruction}`);
      logger.blank();

      const followupMessage = `${preamble}\n\nORIGINAL TASK: ${prompt}\nNEXT STEP: ${verdict.instruction}`;
      workerOutput = await this.runWorker(followupMessage);
      logger.output(workerOutput);
    }

    logger.status(`Max turns (${maxTurns}) reached.`);
    return { success: false, turns: maxTurns, reason: "max_turns" };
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
