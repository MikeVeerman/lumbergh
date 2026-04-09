import { describe, it, expect } from "vitest";
import { parseCliArgs, printUsage, getVersion } from "../../src/cli.js";

describe("parseCliArgs", () => {
  it("parses prompt as single positional arg", () => {
    const result = parseCliArgs(["Solve issue 42"]);
    expect(result).toEqual({
      command: "run",
      prompt: "Solve issue 42",
      maxTurns: undefined,
      loopThreshold: undefined,
      preamble: undefined,
    });
  });

  it("detects init command", () => {
    const result = parseCliArgs(["init"]);
    expect(result).toEqual({ command: "init" });
  });

  it("overrides with flags", () => {
    const result = parseCliArgs([
      "task",
      "--max-turns",
      "10",
      "--loop-threshold",
      "5",
      "--preamble",
      "custom preamble",
    ]);
    expect(result).toEqual({
      command: "run",
      prompt: "task",
      maxTurns: 10,
      loopThreshold: 5,
      preamble: "custom preamble",
    });
  });

  it("throws on missing arguments", () => {
    expect(() => parseCliArgs([])).toThrow("Missing required arguments");
  });

  it("throws on non-numeric max-turns", () => {
    expect(() =>
      parseCliArgs(["task", "--max-turns", "abc"]),
    ).toThrow("must be a positive integer");
  });

  it("throws on zero max-turns", () => {
    expect(() =>
      parseCliArgs(["task", "--max-turns", "0"]),
    ).toThrow("must be a positive integer");
  });

  it("throws on negative loop-threshold", () => {
    expect(() =>
      parseCliArgs(["task", "--loop-threshold=-1"]),
    ).toThrow("must be a positive integer");
  });

  it("throws on empty prompt", () => {
    expect(() => parseCliArgs(["  "])).toThrow("Prompt cannot be empty");
  });

  it("--help throws with usage text", () => {
    expect(() => parseCliArgs(["--help"])).toThrow("Usage: lumbergh");
  });

  it("--version throws with version string", () => {
    expect(() => parseCliArgs(["--version"])).toThrow(/^\d+\.\d+\.\d+/);
  });

  it("returns undefined for unset optional flags", () => {
    const result = parseCliArgs(["task"]);
    expect(result.command).toBe("run");
    if (result.command === "run") {
      expect(result.maxTurns).toBeUndefined();
      expect(result.loopThreshold).toBeUndefined();
      expect(result.preamble).toBeUndefined();
    }
  });
});

describe("printUsage", () => {
  it("returns usage string with init command", () => {
    const usage = printUsage();
    expect(usage).toContain("lumbergh <prompt>");
    expect(usage).toContain("lumbergh init");
    expect(usage).toContain("--max-turns");
  });
});

describe("getVersion", () => {
  it("returns a semver version string from package.json", () => {
    expect(getVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("returns 0.1.1-alpha", () => {
    expect(getVersion()).toBe("0.1.1-alpha");
  });
});
