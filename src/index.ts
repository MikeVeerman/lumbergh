#!/usr/bin/env node
import { parseCliArgs } from "./cli.js";
import { loadConfig, mergeConfig } from "./config.js";
import { initProject, ensureInitialized } from "./init.js";
import { resolveHook } from "./hook-resolver.js";
import { runHook } from "./hook-runner.js";
import { Orchestrator } from "./orchestrator.js";
import { ConsoleLogger } from "./logger.js";

try {
  const cli = parseCliArgs(process.argv.slice(2));
  const cwd = process.cwd();
  const logger = new ConsoleLogger();

  if (cli.command === "init") {
    const { created } = initProject(cwd);
    if (created) {
      logger.status("Initialized .lumbergh/ in current directory.");
    } else {
      logger.status("Already initialized.");
    }
    process.exit(0);
  }

  // Auto-init on first run
  ensureInitialized(cwd);

  const fileConfig = loadConfig(cwd);
  const config = mergeConfig(cli, fileConfig);

  const orchestrator = new Orchestrator({
    dir: cwd,
    ...config,
    hookResolver: (name) => resolveHook(name, cwd),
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
