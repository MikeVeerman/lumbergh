import { execFile } from "node:child_process";
import type { HookResult, HookRunnerOptions, Verdict } from "./types.js";

const MAX_BUFFER = 50 * 1024 * 1024; // 50MB

export function runHook(
  hookPath: string,
  args: string[],
  options?: HookRunnerOptions,
): Promise<HookResult> {
  return new Promise((resolve) => {
    execFile(
      hookPath,
      args,
      {
        cwd: options?.cwd,
        env: { ...process.env, ...options?.env },
        timeout: options?.timeout,
        maxBuffer: MAX_BUFFER,
      },
      (error, stdout, stderr) => {
        const exitCode =
          error && "code" in error && typeof error.code === "number"
            ? error.code
            : error
              ? 1
              : 0;
        resolve({ stdout, stderr, exitCode });
      },
    );
  });
}

export function parseVerdict(output: string): Verdict {
  const trimmed = output.trim();

  if (trimmed === "DONE") {
    return { status: "done" };
  }

  if (trimmed.startsWith("FOLLOWUP:")) {
    const instruction = trimmed.slice("FOLLOWUP:".length);
    if (!instruction.trim()) {
      throw new Error("Verify hook returned FOLLOWUP with empty instruction.");
    }
    return { status: "followup", instruction };
  }

  throw new Error(
    `Verify hook returned invalid format. Expected "DONE" or "FOLLOWUP:<instruction>", got: "${trimmed}"`,
  );
}
