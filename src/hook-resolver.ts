import { existsSync, accessSync, constants } from "node:fs";
import { join } from "node:path";
import { BUILT_IN_HOOKS_DIR } from "./paths.js";
import type { HookName } from "./types.js";

export function resolveHook(
  hookName: HookName,
  projectDir: string,
): string {
  const filename = `${hookName}.sh`;

  // 1. Project-local .lumbergh/hooks/
  const projectLocal = join(projectDir, ".lumbergh", "hooks", filename);
  if (existsSync(projectLocal)) {
    assertExecutable(projectLocal);
    return projectLocal;
  }

  // 2. Built-in defaults
  const builtIn = join(BUILT_IN_HOOKS_DIR, filename);
  if (existsSync(builtIn)) {
    assertExecutable(builtIn);
    return builtIn;
  }

  throw new Error(
    `Hook "${hookName}" not found. Searched:\n` +
      `  - ${projectLocal}\n` +
      `  - ${builtIn}`,
  );
}

function assertExecutable(path: string): void {
  try {
    accessSync(path, constants.X_OK);
  } catch {
    throw new Error(`Hook is not executable: ${path}\nRun: chmod +x ${path}`);
  }
}
