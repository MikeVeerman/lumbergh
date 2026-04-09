import { describe, it, expect, afterEach } from "vitest";
import { Orchestrator } from "../../src/orchestrator.js";
import { runHook } from "../../src/hook-runner.js";
import { ConsoleLogger } from "../../src/logger.js";
import type { HookName, HookRunnerOptions, HookResult } from "../../src/types.js";
import { join } from "node:path";
import { unlinkSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const FIXTURES = join(import.meta.dirname, "..", "fixtures", "hooks");

function nullLogger() {
  return new ConsoleLogger({ write() {} });
}

function fixtureResolver(mapping: Record<HookName, string>) {
  return (name: HookName) => join(FIXTURES, mapping[name]);
}

describe("Integration: Orchestrator with real fixture hooks", () => {
  it("happy path: pass preflight, echo worker, done verify", async () => {
    const o = new Orchestrator({
      dir: "/tmp",
      prompt: "test task",
      preamble: "PREAMBLE",
      maxTurns: 5,
      loopThreshold: 3,
      hookResolver: fixtureResolver({
        preflight: "pass-preflight.sh",
        planner: "fail-planner.sh",
        worker: "echo-worker.sh",
        verify: "done-verify.sh",
      }),
      hookRunner: runHook,
      logger: nullLogger(),
    });

    const result = await o.run();
    expect(result.success).toBe(true);
    expect(result.turns).toBe(1);
    expect(result.reason).toBe("done");
  });

  it("preflight failure aborts early", async () => {
    const o = new Orchestrator({
      dir: "/tmp",
      prompt: "test task",
      preamble: "PREAMBLE",
      maxTurns: 5,
      loopThreshold: 3,
      hookResolver: fixtureResolver({
        preflight: "fail-preflight.sh",
        planner: "fail-planner.sh",
        worker: "echo-worker.sh",
        verify: "done-verify.sh",
      }),
      hookRunner: runHook,
      logger: nullLogger(),
    });

    const result = await o.run();
    expect(result.success).toBe(false);
    expect(result.reason).toBe("preflight_failed");
    expect(result.turns).toBe(0);
  });

  it("followup verify triggers additional worker turns", async () => {
    let verifyCount = 0;
    const counterFile = join(mkdtempSync(join(tmpdir(), "lumbergh-ctr-")), "counter");

    // Wrap runHook to track verify calls and switch behavior
    const wrappedRunner = async (
      path: string,
      args: string[],
      opts?: HookRunnerOptions,
    ): Promise<HookResult> => {
      if (path.includes("verify")) {
        verifyCount++;
        if (verifyCount < 3) {
          return runHook(join(FIXTURES, "followup-verify.sh"), args, opts);
        }
        return runHook(join(FIXTURES, "done-verify.sh"), args, opts);
      }
      if (path.includes("worker")) {
        // Pass shared counter file so each invocation increments
        return runHook(path, args, {
          ...opts,
          env: { ...opts?.env, LUMBERGH_COUNTER_FILE: counterFile },
        });
      }
      return runHook(path, args, opts);
    };

    const o = new Orchestrator({
      dir: "/tmp",
      prompt: "test task",
      preamble: "PREAMBLE",
      maxTurns: 10,
      loopThreshold: 3,
      hookResolver: fixtureResolver({
        preflight: "pass-preflight.sh",
        planner: "fail-planner.sh",
        worker: "counter-worker.sh",
        verify: "done-verify.sh",
      }),
      hookRunner: wrappedRunner,
      logger: nullLogger(),
    });

    const result = await o.run();
    expect(result.success).toBe(true);
    expect(result.turns).toBe(3);
  });

  it("bad verify format returns error", async () => {
    const o = new Orchestrator({
      dir: "/tmp",
      prompt: "test task",
      preamble: "PREAMBLE",
      maxTurns: 5,
      loopThreshold: 3,
      hookResolver: fixtureResolver({
        preflight: "pass-preflight.sh",
        planner: "fail-planner.sh",
        worker: "echo-worker.sh",
        verify: "bad-format-verify.sh",
      }),
      hookRunner: runHook,
      logger: nullLogger(),
    });

    const result = await o.run();
    expect(result.success).toBe(false);
    expect(result.reason).toBe("error");
    expect(result.error).toContain("invalid format");
  });

  it("looping worker hits max turns (loop redirect also loops)", async () => {
    const o = new Orchestrator({
      dir: "/tmp",
      prompt: "test task",
      preamble: "PREAMBLE",
      maxTurns: 5,
      loopThreshold: 3,
      hookResolver: fixtureResolver({
        preflight: "pass-preflight.sh",
        planner: "fail-planner.sh",
        worker: "looping-worker.sh",
        verify: "followup-verify.sh",
      }),
      hookRunner: runHook,
      logger: nullLogger(),
    });

    const result = await o.run();
    // Looping worker always outputs the same thing, even after redirect.
    // Loop detection fires every turn after threshold, verify is only
    // reached on the first 2 turns. Eventually hits max turns.
    expect(result.success).toBe(false);
    expect(result.reason).toBe("max_turns");
  });

  it("session ID extraction from worker output", async () => {
    const receivedEnvs: Array<Record<string, string> | undefined> = [];
    let workerCalls = 0;

    const wrappedRunner = async (
      path: string,
      args: string[],
      opts?: HookRunnerOptions,
    ): Promise<HookResult> => {
      if (path.includes("worker")) {
        workerCalls++;
        receivedEnvs.push(opts?.env);
        if (workerCalls === 1) {
          // First call uses sessionid worker
          return runHook(join(FIXTURES, "sessionid-worker.sh"), args, opts);
        }
        return runHook(join(FIXTURES, "echo-worker.sh"), args, opts);
      }
      if (path.includes("verify")) {
        if (workerCalls < 2) return { stdout: "FOLLOWUP:next\n", stderr: "", exitCode: 0 };
        return { stdout: "DONE\n", stderr: "", exitCode: 0 };
      }
      return runHook(path, args, opts);
    };

    const o = new Orchestrator({
      dir: "/tmp",
      prompt: "test task",
      preamble: "PREAMBLE",
      maxTurns: 5,
      loopThreshold: 3,
      hookResolver: fixtureResolver({
        preflight: "pass-preflight.sh",
        planner: "fail-planner.sh",
        worker: "echo-worker.sh",
        verify: "done-verify.sh",
      }),
      hookRunner: wrappedRunner,
      logger: nullLogger(),
    });

    await o.run();

    // First worker call: no session ID
    expect(receivedEnvs[0]).toEqual({});
    // Second worker call: session ID from first call's output
    expect(receivedEnvs[1]?.LUMBERGH_SESSION_ID).toBe("test-session-123");
  });
});
