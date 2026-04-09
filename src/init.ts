import { existsSync, mkdirSync, copyFileSync, chmodSync } from "node:fs";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { BUILT_IN_HOOKS_DIR } from "./paths.js";
import { DEFAULT_PREAMBLE } from "./types.js";

const HOOK_NAMES = ["preflight.sh", "planner.sh", "worker.sh", "verify.sh"];

const DEFAULT_CONFIG = {
  maxTurns: 20,
  loopThreshold: 3,
  preamble: DEFAULT_PREAMBLE,
};

export function initProject(projectDir: string): { created: boolean } {
  const lumberghDir = join(projectDir, ".lumbergh");

  if (existsSync(lumberghDir)) {
    return { created: false };
  }

  const hooksDir = join(lumberghDir, "hooks");
  mkdirSync(hooksDir, { recursive: true });

  // Write config
  writeFileSync(
    join(lumberghDir, "config.json"),
    JSON.stringify(DEFAULT_CONFIG, null, 2) + "\n",
  );

  // Copy built-in hooks
  for (const name of HOOK_NAMES) {
    const src = join(BUILT_IN_HOOKS_DIR, name);
    const dest = join(hooksDir, name);
    copyFileSync(src, dest);
    chmodSync(dest, 0o755);
  }

  return { created: true };
}

export function ensureInitialized(projectDir: string): void {
  initProject(projectDir);
}
