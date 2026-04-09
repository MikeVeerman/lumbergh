import { describe, it, expect } from "vitest";
import { Orchestrator } from "../../src/orchestrator.js";
import { ConsoleLogger } from "../../src/logger.js";
import type {
  HookResult,
  HookName,
  HookRunnerOptions,
  OrchestratorOptions,
} from "../../src/types.js";

function nullLogger() {
  return new ConsoleLogger({ write() {} });
}

function ok(stdout: string): HookResult {
  return { stdout, stderr: "", exitCode: 0, timedOut: false };
}

function fail(stdout: string, stderr = ""): HookResult {
  return { stdout, stderr, exitCode: 1, timedOut: false };
}

type RunnerFn = (
  path: string,
  args: string[],
  opts?: HookRunnerOptions,
) => Promise<HookResult>;

interface MockSetup {
  preflight?: () => Promise<HookResult>;
  worker?: (args: string[], opts?: HookRunnerOptions) => Promise<HookResult>;
  verify?: (args: string[], opts?: HookRunnerOptions) => Promise<HookResult>;
}

function createOrchestrator(
  mocks: MockSetup,
  overrides?: Partial<OrchestratorOptions>,
): Orchestrator {
  const hookResolver = (name: HookName) => `/mock/${name}.sh`;

  const hookRunner: RunnerFn = async (path, args, opts) => {
    if (path.includes("preflight")) {
      return mocks.preflight
        ? mocks.preflight()
        : Promise.resolve(ok("preflight ok"));
    }
    if (path.includes("worker")) {
      // Solution check describe request — always return a matching description
      const msg = args?.[1] ?? "";
      if (msg.includes("Describe the solution")) {
        return Promise.resolve(ok('{"type":"text","text":"src/app.ts: fixed the bug"}'));
      }
      if (mocks.worker) return mocks.worker(args, opts);
      return Promise.resolve(ok("worker output"));
    }
    if (path.includes("verify")) {
      return mocks.verify
        ? mocks.verify(args, opts)
        : Promise.resolve(ok("DONE"));
    }
    if (path.includes("planner")) {
      // Default: planner fails so we fall back to single-task mode
      return Promise.resolve({ stdout: "", stderr: "", exitCode: 1, timedOut: false });
    }
    if (path.includes("git")) {
      // Solution check: git diff --name-only returns fake app file
      return Promise.resolve(ok("src/app.ts"));
    }
    throw new Error(`Unknown hook: ${path}`);
  };

  return new Orchestrator({
    dir: "/mock/project",
    prompt: "Solve issue 42",
    preamble: "TEST PREAMBLE",
    maxTurns: 20,
    loopThreshold: 3,
    hookResolver,
    hookRunner,
    logger: nullLogger(),
    ...overrides,
  });
}

describe("Orchestrator", () => {
  it("happy path: preflight pass, worker, verify DONE in 1 turn", async () => {
    const o = createOrchestrator({});
    const result = await o.run();
    expect(result.success).toBe(true);
    expect(result.turns).toBe(1);
    expect(result.reason).toBe("done");
  });

  it("multiple followups then DONE", async () => {
    let verifyCallCount = 0;
    let workerCallCount = 0;
    const o = createOrchestrator({
      worker: async () => {
        workerCallCount++;
        return ok(`worker output ${workerCallCount}`);
      },
      verify: async () => {
        verifyCallCount++;
        if (verifyCallCount < 3) {
          return ok("FOLLOWUP:do more work");
        }
        return ok("DONE");
      },
    });

    const result = await o.run();
    expect(result.success).toBe(true);
    expect(result.turns).toBe(3);
    expect(result.reason).toBe("done");
  });

  it("preflight failure returns early", async () => {
    const o = createOrchestrator({
      preflight: async () => fail("tests broken", "npm ERR"),
    });

    const result = await o.run();
    expect(result.success).toBe(false);
    expect(result.turns).toBe(0);
    expect(result.reason).toBe("preflight_failed");
    expect(result.error).toContain("tests broken");
  });

  it("max turns when verify always returns FOLLOWUP", async () => {
    const o = createOrchestrator(
      {
        verify: async () => ok("FOLLOWUP:keep going"),
      },
      { maxTurns: 5 },
    );

    const result = await o.run();
    expect(result.success).toBe(false);
    expect(result.turns).toBe(5);
    expect(result.reason).toBe("max_turns");
  });

  it("loop detection triggers redirect after N identical outputs", async () => {
    let workerCallCount = 0;
    const workerMessages: string[] = [];

    const o = createOrchestrator(
      {
        worker: async (args) => {
          workerCallCount++;
          workerMessages.push(args[1]); // message is second arg
          return ok("identical output");
        },
        verify: async () => {
          // Always FOLLOWUP so the loop continues
          return ok("FOLLOWUP:next step");
        },
      },
      { loopThreshold: 3, maxTurns: 10 },
    );

    await o.run();

    // After 3 identical outputs, the 4th worker call should be a redirect
    const redirectMsg = workerMessages.find((m) =>
      m.includes("stuck in a loop"),
    );
    expect(redirectMsg).toBeDefined();
  });

  it("loop then recovery leads to success", async () => {
    let workerCallCount = 0;
    let verifyCallCount = 0;

    const o = createOrchestrator(
      {
        worker: async () => {
          workerCallCount++;
          // First 3 outputs identical, then different
          if (workerCallCount <= 3) return ok("same output");
          return ok("different output after redirect");
        },
        verify: async () => {
          verifyCallCount++;
          // Let it run through loop detection, then DONE
          if (verifyCallCount >= 4) return ok("DONE");
          return ok("FOLLOWUP:next");
        },
      },
      { loopThreshold: 3, maxTurns: 10 },
    );

    const result = await o.run();
    expect(result.success).toBe(true);
  });

  it("bad verify format returns error", async () => {
    const o = createOrchestrator({
      verify: async () => ok("I think it's done maybe"),
    });

    const result = await o.run();
    expect(result.success).toBe(false);
    expect(result.reason).toBe("error");
    expect(result.error).toContain("invalid format");
  });

  it("session ID is extracted from worker output and propagated", async () => {
    let workerCallCount = 0;
    const receivedEnvs: Array<Record<string, string> | undefined> = [];

    const o = createOrchestrator({
      worker: async (_args, opts) => {
        workerCallCount++;
        receivedEnvs.push(opts?.env);
        if (workerCallCount === 1) {
          return ok('{"sessionID":"sess-abc-123","output":"did stuff"}');
        }
        return ok("followup output");
      },
      verify: async () => {
        if (workerCallCount < 2) return ok("FOLLOWUP:do more");
        return ok("DONE");
      },
    });

    await o.run();

    // First call should have no session ID
    expect(receivedEnvs[0]).toEqual({});
    // Second call should have session ID from first output
    expect(receivedEnvs[1]?.LUMBERGH_SESSION_ID).toBe("sess-abc-123");
  });

  it("followup message contains ORIGINAL TASK and NEXT STEP", async () => {
    let verifyCount = 0;
    const workerMessages: string[] = [];

    const o = createOrchestrator({
      worker: async (args) => {
        workerMessages.push(args[1]);
        return ok("output");
      },
      verify: async () => {
        verifyCount++;
        if (verifyCount === 1) return ok("FOLLOWUP:create a branch");
        return ok("DONE");
      },
    });

    await o.run();

    // First message should have TASK:
    expect(workerMessages[0]).toContain("TASK: Solve issue 42");
    // Second message should have ORIGINAL TASK and NEXT STEP
    expect(workerMessages[1]).toContain("ORIGINAL TASK: Solve issue 42");
    expect(workerMessages[1]).toContain("NEXT STEP: create a branch");
  });

  it("preamble is included in all worker messages", async () => {
    let verifyCount = 0;
    const workerMessages: string[] = [];

    const o = createOrchestrator({
      worker: async (args) => {
        workerMessages.push(args[1]);
        return ok("output");
      },
      verify: async () => {
        verifyCount++;
        if (verifyCount === 1) return ok("FOLLOWUP:next");
        return ok("DONE");
      },
    });

    await o.run();

    // All worker messages except the solution-check describe should contain the preamble
    for (const msg of workerMessages) {
      if (msg.includes("Describe the solution")) continue;
      expect(msg).toContain("TEST PREAMBLE");
    }
  });

  it("verify receives project dir and LUMBERGH_INITIAL_BRANCH env", async () => {
    let verifyArgs: string[] = [];
    let verifyEnv: Record<string, string> | undefined;

    const o = createOrchestrator({
      verify: async (args, opts) => {
        verifyArgs = args;
        verifyEnv = opts?.env;
        return ok("DONE");
      },
    });

    await o.run();

    expect(verifyArgs[0]).toBe("/mock/project");
    expect(verifyEnv?.LUMBERGH_INITIAL_BRANCH).toBe("main");
  });

  it("empty sessionID string is not propagated", async () => {
    let workerCallCount = 0;
    const receivedEnvs: Array<Record<string, string> | undefined> = [];

    const o = createOrchestrator({
      worker: async (_args, opts) => {
        workerCallCount++;
        receivedEnvs.push(opts?.env);
        if (workerCallCount === 1) {
          return ok('{"sessionID":"","output":"stuff"}');
        }
        return ok("followup output");
      },
      verify: async () => {
        if (workerCallCount < 2) return ok("FOLLOWUP:do more");
        return ok("DONE");
      },
    });

    await o.run();

    expect(receivedEnvs[0]).toEqual({});
    expect(receivedEnvs[1]).toEqual({});
  });

  it("no sessionID in output leaves env empty", async () => {
    let workerCallCount = 0;
    const receivedEnvs: Array<Record<string, string> | undefined> = [];

    const o = createOrchestrator({
      worker: async (_args, opts) => {
        workerCallCount++;
        receivedEnvs.push(opts?.env);
        return ok("just plain text output");
      },
      verify: async () => {
        if (workerCallCount < 2) return ok("FOLLOWUP:do more");
        return ok("DONE");
      },
    });

    await o.run();

    expect(receivedEnvs[0]).toEqual({});
    expect(receivedEnvs[1]).toEqual({});
  });

  it("sessionID persists across multiple followup turns", async () => {
    let workerCallCount = 0;
    const receivedEnvs: Array<Record<string, string> | undefined> = [];

    const o = createOrchestrator({
      worker: async (_args, opts) => {
        workerCallCount++;
        receivedEnvs.push(opts?.env);
        if (workerCallCount === 1) {
          return ok('{"sessionID":"persist-123"}');
        }
        return ok("plain output");
      },
      verify: async () => {
        if (workerCallCount < 4) return ok("FOLLOWUP:do more");
        return ok("DONE");
      },
    });

    await o.run();

    // First call has no session ID
    expect(receivedEnvs[0]).toEqual({});
    // Turns 2, 3, and 4 all receive the persisted session ID
    expect(receivedEnvs[1]).toEqual({ LUMBERGH_SESSION_ID: "persist-123" });
    expect(receivedEnvs[2]).toEqual({ LUMBERGH_SESSION_ID: "persist-123" });
    expect(receivedEnvs[3]).toEqual({ LUMBERGH_SESSION_ID: "persist-123" });
  });

  it("preflight receives project dir and prompt", async () => {
    let preflightCalled = false;
    let runnerArgs: string[] = [];

    const hookRunner: RunnerFn = async (path, args) => {
      if (path.includes("preflight")) {
        preflightCalled = true;
        runnerArgs = args;
        return fail("stop");
      }
      return ok("");
    };

    const o = new Orchestrator({
      dir: "/my/project",
      prompt: "Fix bug 99",
      preamble: "P",
      maxTurns: 5,
      loopThreshold: 3,
      hookResolver: (name) => `/mock/${name}.sh`,
      hookRunner,
      logger: nullLogger(),
    });

    await o.run();

    expect(preflightCalled).toBe(true);
    expect(runnerArgs).toEqual(["/my/project", "Fix bug 99"]);
  });
});
