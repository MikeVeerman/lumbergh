import { describe, it, expect } from "vitest";
import { parseCliArgs, printUsage } from "../../src/cli.js";
import { DEFAULT_PREAMBLE } from "../../src/types.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmpDir = mkdtempSync(join(tmpdir(), "lumbergh-cli-test-"));

describe("parseCliArgs", () => {
  it("parses two positional args correctly", () => {
    const opts = parseCliArgs([tmpDir, "Solve issue 42"]);
    expect(opts.dir).toBe(tmpDir);
    expect(opts.prompt).toBe("Solve issue 42");
  });

  it("applies defaults for optional args", () => {
    const opts = parseCliArgs([tmpDir, "task"]);
    expect(opts.maxTurns).toBe(20);
    expect(opts.loopThreshold).toBe(3);
    expect(opts.preamble).toBe(DEFAULT_PREAMBLE);
    expect(opts.hooksDir).toBeUndefined();
  });

  it("overrides defaults with flags", () => {
    const opts = parseCliArgs([
      tmpDir,
      "task",
      "--max-turns",
      "10",
      "--loop-threshold",
      "5",
      "--preamble",
      "custom preamble",
      "--hooks-dir",
      "/some/path",
    ]);
    expect(opts.maxTurns).toBe(10);
    expect(opts.loopThreshold).toBe(5);
    expect(opts.preamble).toBe("custom preamble");
    expect(opts.hooksDir).toBe("/some/path");
  });

  it("throws on missing positional args", () => {
    expect(() => parseCliArgs([])).toThrow("Missing required arguments");
    expect(() => parseCliArgs([tmpDir])).toThrow("Missing required arguments");
  });

  it("throws on non-existent directory", () => {
    expect(() => parseCliArgs(["/no/such/dir", "task"])).toThrow(
      "Directory does not exist",
    );
  });

  it("throws on non-numeric max-turns", () => {
    expect(() =>
      parseCliArgs([tmpDir, "task", "--max-turns", "abc"]),
    ).toThrow("must be a positive integer");
  });

  it("throws on zero max-turns", () => {
    expect(() =>
      parseCliArgs([tmpDir, "task", "--max-turns", "0"]),
    ).toThrow("must be a positive integer");
  });

  it("throws on negative loop-threshold", () => {
    expect(() =>
      parseCliArgs([tmpDir, "task", "--loop-threshold=-1"]),
    ).toThrow("must be a positive integer");
  });

  it("throws on empty prompt", () => {
    expect(() => parseCliArgs([tmpDir, "  "])).toThrow(
      "Prompt cannot be empty",
    );
  });

  it("resolves relative dir to absolute path", () => {
    const opts = parseCliArgs([".", "task"]);
    expect(opts.dir).toMatch(/^\//);
  });

  it("--help throws with usage text", () => {
    expect(() => parseCliArgs(["--help"])).toThrow("Usage: lumbergh");
  });
});

describe("printUsage", () => {
  it("returns usage string", () => {
    const usage = printUsage();
    expect(usage).toContain("lumbergh <dir> <prompt>");
    expect(usage).toContain("--max-turns");
    expect(usage).toContain("--hooks-dir");
  });
});
