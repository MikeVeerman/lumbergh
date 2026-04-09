import { describe, it, expect } from "vitest";
import { runHook, parseVerdict } from "../../src/hook-runner.js";
import { join } from "node:path";

const FIXTURES = join(import.meta.dirname, "..", "fixtures", "hooks");

describe("runHook", () => {
  it("captures stdout from a script", async () => {
    const result = await runHook(join(FIXTURES, "pass-preflight.sh"), []);
    expect(result.stdout.trim()).toBe("Preflight passed");
    expect(result.exitCode).toBe(0);
    expect(result.timedOut).toBe(false);
  });

  it("captures stderr separately", async () => {
    const result = await runHook(join(FIXTURES, "stderr-hook.sh"), []);
    expect(result.stdout.trim()).toBe("stdout line");
    expect(result.stderr.trim()).toBe("stderr line");
  });

  it("returns correct exit code on failure", async () => {
    const result = await runHook(join(FIXTURES, "fail-preflight.sh"), []);
    expect(result.exitCode).toBe(1);
  });

  it("passes arguments to the script", async () => {
    const result = await runHook(join(FIXTURES, "echo-worker.sh"), [
      "/some/dir",
      "hello world",
    ]);
    expect(result.stdout.trim()).toBe("Worker received: hello world");
  });

  it("passes environment variables", async () => {
    const result = await runHook(join(FIXTURES, "env-echo.sh"), [], {
      env: { LUMBERGH_SESSION_ID: "abc123" },
    });
    expect(result.stdout.trim()).toBe("SESSION=abc123");
  });

  it("returns exitCode 1 for non-existent hook path", async () => {
    const result = await runHook("/nonexistent/path.sh", []);
    expect(result.exitCode).toBe(1);
    expect(result.timedOut).toBe(false);
  });

  it("detects timeout via timedOut flag", async () => {
    const result = await runHook(join(FIXTURES, "slow-hook.sh"), [], {
      timeout: 100,
    });
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).not.toBe(0);
  });
});

describe("parseVerdict", () => {
  it('parses "DONE" correctly', () => {
    expect(parseVerdict("DONE")).toEqual({ status: "done" });
  });

  it("parses FOLLOWUP with instruction", () => {
    expect(parseVerdict("FOLLOWUP:create a branch")).toEqual({
      status: "followup",
      instruction: "create a branch",
    });
  });

  it("preserves full multi-word instruction", () => {
    const v = parseVerdict(
      "FOLLOWUP:Stage and commit your changes using git. Then push.",
    );
    expect(v).toEqual({
      status: "followup",
      instruction: "Stage and commit your changes using git. Then push.",
    });
  });

  it("handles trailing newline", () => {
    expect(parseVerdict("DONE\n")).toEqual({ status: "done" });
    expect(parseVerdict("FOLLOWUP:do it\n")).toEqual({
      status: "followup",
      instruction: "do it",
    });
  });

  it("throws on random garbage", () => {
    expect(() => parseVerdict("I think the task is done")).toThrow(
      "invalid format",
    );
  });

  it("throws on empty string", () => {
    expect(() => parseVerdict("")).toThrow("invalid format");
  });

  it("throws on FOLLOWUP with empty instruction", () => {
    expect(() => parseVerdict("FOLLOWUP:")).toThrow("empty instruction");
  });

  it("throws on FOLLOWUP with whitespace-only instruction", () => {
    expect(() => parseVerdict("FOLLOWUP:   ")).toThrow("empty instruction");
  });
});
