import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { loadConfig, mergeConfig } from "../../src/config.js";
import { DEFAULT_PREAMBLE } from "../../src/types.js";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "lumbergh-config-"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("loadConfig", () => {
  it("returns empty object when config file missing", () => {
    expect(loadConfig(tmpDir)).toEqual({});
  });

  it("reads valid config", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({ maxTurns: 10, loopThreshold: 5, preamble: "custom" }),
    );
    expect(loadConfig(tmpDir)).toEqual({
      maxTurns: 10,
      loopThreshold: 5,
      preamble: "custom",
    });
  });

  it("ignores unknown fields", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({ maxTurns: 10, unknownField: true }),
    );
    expect(loadConfig(tmpDir)).toEqual({ maxTurns: 10 });
  });

  it("ignores fields with wrong types", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({ maxTurns: "not a number", preamble: 42 }),
    );
    expect(loadConfig(tmpDir)).toEqual({});
  });

  it("throws on malformed JSON", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "config.json"), "not json {{{");
    expect(() => loadConfig(tmpDir)).toThrow();
  });

  it("ignores zero maxTurns", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "config.json"), JSON.stringify({ maxTurns: 0 }));
    expect(loadConfig(tmpDir)).toEqual({});
  });

  it("ignores negative loopThreshold", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({ loopThreshold: -1 }),
    );
    expect(loadConfig(tmpDir)).toEqual({});
  });

  it("ignores float maxTurns", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({ maxTurns: 2.5 }),
    );
    expect(loadConfig(tmpDir)).toEqual({});
  });

  it("accepts large positive integers", () => {
    const dir = join(tmpDir, ".lumbergh");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "config.json"),
      JSON.stringify({ maxTurns: 1000 }),
    );
    expect(loadConfig(tmpDir)).toEqual({ maxTurns: 1000 });
  });
});

describe("mergeConfig", () => {
  const baseCli = { command: "run" as const, prompt: "Fix bug" };

  it("uses hardcoded defaults when no overrides", () => {
    const result = mergeConfig(baseCli, {});
    expect(result).toEqual({
      prompt: "Fix bug",
      maxTurns: 20,
      loopThreshold: 3,
      preamble: DEFAULT_PREAMBLE,
    });
  });

  it("file config overrides defaults", () => {
    const result = mergeConfig(baseCli, { maxTurns: 10 });
    expect(result.maxTurns).toBe(10);
    expect(result.loopThreshold).toBe(3); // still default
  });

  it("CLI flags override file config", () => {
    const result = mergeConfig(
      { ...baseCli, maxTurns: 5 },
      { maxTurns: 10 },
    );
    expect(result.maxTurns).toBe(5);
  });

  it("CLI flags override defaults even without file config", () => {
    const result = mergeConfig(
      { ...baseCli, preamble: "custom" },
      {},
    );
    expect(result.preamble).toBe("custom");
  });

  it("full precedence: CLI > file > default", () => {
    const result = mergeConfig(
      { ...baseCli, maxTurns: 1 },
      { maxTurns: 10, loopThreshold: 5, preamble: "file preamble" },
    );
    expect(result.maxTurns).toBe(1); // CLI wins
    expect(result.loopThreshold).toBe(5); // file wins over default
    expect(result.preamble).toBe("file preamble"); // file wins over default
  });
});
