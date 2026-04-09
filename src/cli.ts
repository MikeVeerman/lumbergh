import { parseArgs } from "node:util";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { CliOptions } from "./types.js";
import { DEFAULT_PREAMBLE } from "./types.js";

export function printUsage(): string {
  return `Usage: lumbergh <dir> <prompt> [options]

Positional:
  dir                    Path to the target project
  prompt                 Task description (e.g., "Solve Github issue 42")

Options:
  --max-turns <n>        Maximum turns (default: 20)
  --loop-threshold <n>   Consecutive identical outputs before redirect (default: 3)
  --preamble <text>      Override the default preamble
  --hooks-dir <path>     Explicit hooks directory
  --help                 Show this help`;
}

export function parseCliArgs(argv: string[]): CliOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      "max-turns": { type: "string" },
      "loop-threshold": { type: "string" },
      preamble: { type: "string" },
      "hooks-dir": { type: "string" },
      help: { type: "boolean" },
    },
    allowPositionals: true,
    strict: true,
  });

  if (values.help) {
    throw new Error(printUsage());
  }

  if (positionals.length < 2) {
    throw new Error(
      `Missing required arguments. Expected: lumbergh <dir> <prompt>\n\n${printUsage()}`,
    );
  }

  const dir = resolve(positionals[0]);
  const prompt = positionals[1];

  if (!prompt.trim()) {
    throw new Error("Prompt cannot be empty.");
  }

  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    throw new Error(`Directory does not exist: ${dir}`);
  }

  const maxTurns = parsePositiveInt(values["max-turns"], "max-turns", 20);
  const loopThreshold = parsePositiveInt(
    values["loop-threshold"],
    "loop-threshold",
    3,
  );

  return {
    dir,
    prompt,
    maxTurns,
    loopThreshold,
    preamble: values.preamble ?? DEFAULT_PREAMBLE,
    hooksDir: values["hooks-dir"],
  };
}

function parsePositiveInt(
  value: string | undefined,
  name: string,
  defaultValue: number,
): number {
  if (value === undefined) return defaultValue;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`--${name} must be a positive integer, got: ${value}`);
  }
  return n;
}
