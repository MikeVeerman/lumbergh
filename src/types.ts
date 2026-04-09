export interface HookResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
}

export type Verdict =
  | { status: "done" }
  | { status: "followup"; instruction: string };

export type CliResult =
  | { command: "init" }
  | { command: "run"; prompt: string; maxTurns?: number; loopThreshold?: number; preamble?: string };

export interface ProjectConfig {
  maxTurns?: number;
  loopThreshold?: number;
  preamble?: string;
}

export type HookName = "preflight" | "planner" | "worker" | "verify";

export interface HookRunnerOptions {
  cwd?: string;
  env?: Record<string, string>;
  timeout?: number;
}

export interface OrchestratorOptions {
  dir: string;
  prompt: string;
  preamble: string;
  maxTurns: number;
  loopThreshold: number;
  hookResolver: (name: HookName) => string;
  hookRunner: (
    path: string,
    args: string[],
    opts?: HookRunnerOptions,
  ) => Promise<HookResult>;
  logger: Logger;
}

export interface OrchestratorResult {
  success: boolean;
  turns: number;
  reason: "done" | "max_turns" | "preflight_failed" | "error";
  error?: string;
}

export interface Logger {
  banner(text: string): void;
  stage(text: string): void;
  status(text: string): void;
  error(text: string): void;
  turn(n: number, text: string): void;
  output(text: string): void;
  blank(): void;
}

export const DEFAULT_PREAMBLE =
  "RULES: Act immediately, no confirmation needed. Do not run ls on large dirs. " +
  "Do not summarize or ask how to help. Tests already pass — only rerun after " +
  "your changes. Finish by: 1) create feature branch, 2) commit, 3) push, " +
  "4) create PR referencing the issue. Do NOT close the issue.";
