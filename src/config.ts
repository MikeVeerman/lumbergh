import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { CliResult, ProjectConfig } from "./types.js";
import { DEFAULT_PREAMBLE } from "./types.js";

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export function loadConfig(projectDir: string): ProjectConfig {
  const configPath = join(projectDir, ".lumbergh", "config.json");
  if (!existsSync(configPath)) return {};

  const raw = readFileSync(configPath, "utf-8");
  const parsed = JSON.parse(raw);

  const config: ProjectConfig = {};
  if (isPositiveInt(parsed.maxTurns)) config.maxTurns = parsed.maxTurns;
  if (isPositiveInt(parsed.loopThreshold)) config.loopThreshold = parsed.loopThreshold;
  if (typeof parsed.preamble === "string") config.preamble = parsed.preamble;

  return config;
}

export interface ResolvedConfig {
  prompt: string;
  maxTurns: number;
  loopThreshold: number;
  preamble: string;
}

export function mergeConfig(
  cli: Extract<CliResult, { command: "run" }>,
  file: ProjectConfig,
): ResolvedConfig {
  return {
    prompt: cli.prompt,
    maxTurns: cli.maxTurns ?? file.maxTurns ?? 20,
    loopThreshold: cli.loopThreshold ?? file.loopThreshold ?? 3,
    preamble: cli.preamble ?? file.preamble ?? DEFAULT_PREAMBLE,
  };
}
