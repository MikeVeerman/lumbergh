import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { resolveHook } from "../../src/hook-resolver.js";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  chmodSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "lumbergh-resolver-"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

function createHook(dir: string, name: string): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(path, "#!/bin/bash\nexit 0\n");
  chmodSync(path, 0o755);
  return path;
}

describe("resolveHook", () => {
  it("resolves to project-local hook when it exists", () => {
    const hookDir = join(tmpDir, ".lumbergh", "hooks");
    const hookPath = createHook(hookDir, "preflight.sh");

    const result = resolveHook("preflight", tmpDir);
    expect(result).toBe(hookPath);
  });

  it("falls back to built-in default when project has no hooks", () => {
    const result = resolveHook("preflight", tmpDir);
    expect(result).toContain("hooks/preflight.sh");
  });

  it("project-local overrides built-in default", () => {
    const hookDir = join(tmpDir, ".lumbergh", "hooks");
    const hookPath = createHook(hookDir, "worker.sh");

    const result = resolveHook("worker", tmpDir);
    expect(result).toBe(hookPath);
  });

  it("throws when hook exists but is not executable", () => {
    const hookDir = join(tmpDir, ".lumbergh", "hooks");
    mkdirSync(hookDir, { recursive: true });
    const hookPath = join(hookDir, "preflight.sh");
    writeFileSync(hookPath, "#!/bin/bash\nexit 0\n");
    chmodSync(hookPath, 0o644);

    expect(() => resolveHook("preflight", tmpDir)).toThrow("not executable");
  });

  it("works for all three hook names", () => {
    const hookDir = join(tmpDir, ".lumbergh", "hooks");
    for (const name of ["preflight", "worker", "verify"] as const) {
      createHook(hookDir, `${name}.sh`);
      expect(() => resolveHook(name, tmpDir)).not.toThrow();
    }
  });

  it("resolves built-in defaults for all hook names", () => {
    for (const name of ["preflight", "worker", "verify"] as const) {
      const result = resolveHook(name, tmpDir);
      expect(result).toContain(`hooks/${name}.sh`);
    }
  });
});
