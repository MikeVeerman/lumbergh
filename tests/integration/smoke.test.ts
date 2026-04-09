import { describe, it, expect, beforeAll } from "vitest";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = join(import.meta.dirname, "../..");
const CLI = join(ROOT, "dist/index.js");

describe("Compiled CLI smoke test", () => {
  beforeAll(() => {
    execFileSync("npx", ["tsc"], { cwd: ROOT });
  });

  it("--help shows usage text", () => {
    try {
      execFileSync("node", [CLI, "--help"], { encoding: "utf-8" });
    } catch (e: any) {
      expect(e.stderr).toContain("Usage: lumbergh");
      return;
    }
    throw new Error("Expected --help to exit non-zero");
  });

  it("--version shows semver", () => {
    try {
      execFileSync("node", [CLI, "--version"], { encoding: "utf-8" });
    } catch (e: any) {
      expect(e.stderr).toMatch(/\d+\.\d+\.\d+/);
      return;
    }
    throw new Error("Expected --version to exit non-zero");
  });

  it("init creates .lumbergh directory in cwd", () => {
    const tmp = mkdtempSync(join(tmpdir(), "lumbergh-smoke-"));
    try {
      execFileSync("node", [CLI, "init"], { cwd: tmp, encoding: "utf-8" });
      expect(existsSync(join(tmp, ".lumbergh", "config.json"))).toBe(true);
      expect(existsSync(join(tmp, ".lumbergh", "hooks", "worker.sh"))).toBe(
        true,
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
