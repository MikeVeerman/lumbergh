import { existsSync, accessSync, constants } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { HookName } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = join(__dirname, "..");

export function resolveHook(
  hookName: HookName,
  projectDir: string,
  explicitHooksDir?: string,
): string {
  const filename = `${hookName}.sh`;

  // 1. Explicit hooks dir (highest precedence)
  if (explicitHooksDir) {
    const explicit = join(explicitHooksDir, filename);
    if (existsSync(explicit)) {
      assertExecutable(explicit);
      return explicit;
    }
  }

  // 2. Project-local .lumbergh/hooks/
  const projectLocal = join(projectDir, ".lumbergh", "hooks", filename);
  if (existsSync(projectLocal)) {
    assertExecutable(projectLocal);
    return projectLocal;
  }

  // 3. Built-in defaults
  const builtIn = join(PACKAGE_ROOT, "hooks", filename);
  if (existsSync(builtIn)) {
    assertExecutable(builtIn);
    return builtIn;
  }

  throw new Error(
    `Hook "${hookName}" not found. Searched:\n` +
      (explicitHooksDir ? `  - ${join(explicitHooksDir, filename)}\n` : "") +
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
