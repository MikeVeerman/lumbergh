import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE_ROOT } from "./paths.js";
import type { CliResult } from "./types.js";

export function getVersion(): string {
  const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf-8"));
  return pkg.version;
}

export function printUsage(): string {
  return `Usage: lumbergh <prompt> [options]
       lumbergh init

Commands:
  init                   Initialize .lumbergh/ in the current directory
  <prompt>               Task description (e.g., "Solve Github issue 42")

Options:
  --max-turns <n>        Maximum turns (default: 20)
  --loop-threshold <n>   Consecutive identical outputs before redirect (default: 3)
  --preamble <text>      Override the default preamble
  --version              Show version
  --help                 Show this help`;
}

export function parseCliArgs(argv: string[]): CliResult {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      "max-turns": { type: "string" },
      "loop-threshold": { type: "string" },
      preamble: { type: "string" },
      version: { type: "boolean" },
      help: { type: "boolean" },
    },
    allowPositionals: true,
    strict: true,
  });

  if (values.version) {
    throw new Error(getVersion());
  }

  if (values.help) {
    throw new Error(printUsage());
  }

  if (positionals.length === 0) {
    throw new Error(
      `Missing required arguments.\n\n${printUsage()}`,
    );
  }

  if (positionals[0] === "init") {
    return { command: "init" };
  }

  const prompt = positionals[0];

  if (!prompt.trim()) {
    throw new Error("Prompt cannot be empty.");
  }

  const maxTurns = parsePositiveInt(values["max-turns"], "max-turns");
  const loopThreshold = parsePositiveInt(
    values["loop-threshold"],
    "loop-threshold",
  );

  return {
    command: "run",
    prompt,
    maxTurns,
    loopThreshold,
    preamble: values.preamble,
  };
}

function parsePositiveInt(
  value: string | undefined,
  name: string,
): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`--${name} must be a positive integer, got: ${value}`);
  }
  return n;
}
