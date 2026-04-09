#!/usr/bin/env node
import { parseCliArgs } from "./cli.js";
import { resolveHook } from "./hook-resolver.js";
import { runHook } from "./hook-runner.js";
import { Orchestrator } from "./orchestrator.js";
import { ConsoleLogger } from "./logger.js";

try {
  const options = parseCliArgs(process.argv.slice(2));
  const logger = new ConsoleLogger();

  const orchestrator = new Orchestrator({
    ...options,
    hookResolver: (name) => resolveHook(name, options.dir, options.hooksDir),
    hookRunner: runHook,
    logger,
  });

  const result = await orchestrator.run();

  if (!result.success) {
    logger.blank();
    logger.status(`Finished: ${result.reason} (${result.turns} turns)`);
  }

  process.exit(result.success ? 0 : 1);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
