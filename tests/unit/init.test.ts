import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { initProject, ensureInitialized } from "../../src/init.js";
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  readFileSync,
  accessSync,
  constants,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "lumbergh-init-"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("initProject", () => {
  it("creates .lumbergh directory structure", () => {
    const result = initProject(tmpDir);
    expect(result.created).toBe(true);
    expect(existsSync(join(tmpDir, ".lumbergh"))).toBe(true);
    expect(existsSync(join(tmpDir, ".lumbergh", "hooks"))).toBe(true);
  });

  it("creates config.json with defaults", () => {
    initProject(tmpDir);
    const config = JSON.parse(
      readFileSync(join(tmpDir, ".lumbergh", "config.json"), "utf-8"),
    );
    expect(config.maxTurns).toBe(20);
    expect(config.loopThreshold).toBe(3);
    expect(typeof config.preamble).toBe("string");
  });

  it("copies all three hook scripts", () => {
    initProject(tmpDir);
    const hooksDir = join(tmpDir, ".lumbergh", "hooks");
    expect(existsSync(join(hooksDir, "preflight.sh"))).toBe(true);
    expect(existsSync(join(hooksDir, "worker.sh"))).toBe(true);
    expect(existsSync(join(hooksDir, "verify.sh"))).toBe(true);
  });

  it("hook scripts are executable", () => {
    initProject(tmpDir);
    const hooksDir = join(tmpDir, ".lumbergh", "hooks");
    for (const name of ["preflight.sh", "worker.sh", "verify.sh"]) {
      expect(() =>
        accessSync(join(hooksDir, name), constants.X_OK),
      ).not.toThrow();
    }
  });

  it("returns created: false when .lumbergh already exists", () => {
    mkdirSync(join(tmpDir, ".lumbergh"));
    const result = initProject(tmpDir);
    expect(result.created).toBe(false);
  });

  it("does not overwrite existing .lumbergh directory", () => {
    mkdirSync(join(tmpDir, ".lumbergh"));
    initProject(tmpDir);
    // hooks dir should NOT exist since we didn't create it
    expect(existsSync(join(tmpDir, ".lumbergh", "hooks"))).toBe(false);
  });
});

describe("ensureInitialized", () => {
  it("creates .lumbergh when missing", () => {
    ensureInitialized(tmpDir);
    expect(existsSync(join(tmpDir, ".lumbergh"))).toBe(true);
  });

  it("does nothing when .lumbergh already exists", () => {
    mkdirSync(join(tmpDir, ".lumbergh"));
    ensureInitialized(tmpDir);
    // Should not create hooks dir inside existing .lumbergh
    expect(existsSync(join(tmpDir, ".lumbergh", "hooks"))).toBe(false);
  });
});
