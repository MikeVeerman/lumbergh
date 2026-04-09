import { describe, it, expect } from "vitest";
import { ConsoleLogger } from "../../src/logger.js";

function createBufferLogger() {
  let buf = "";
  const stream = { write(s: string) { buf += s; } };
  const logger = new ConsoleLogger(stream);
  return { logger, output: () => buf };
}

describe("ConsoleLogger", () => {
  it("banner formats with box drawing", () => {
    const { logger, output } = createBufferLogger();
    logger.banner("test task");
    expect(output()).toContain("lumbergh: test task");
    expect(output()).toContain("╔");
    expect(output()).toContain("╚");
  });

  it("stage formats with line drawing", () => {
    const { logger, output } = createBufferLogger();
    logger.stage("Planning");
    expect(output()).toContain("─── Planning");
  });

  it("status formats with indent", () => {
    const { logger, output } = createBufferLogger();
    logger.status("pulling latest");
    expect(output()).toBe("  pulling latest\n");
  });

  it("error formats with ERROR: prefix", () => {
    const { logger, output } = createBufferLogger();
    logger.error("not on main");
    expect(output()).toBe("  ERROR: not on main\n");
  });

  it("turn formats with turn number", () => {
    const { logger, output } = createBufferLogger();
    logger.turn(3, "Verifying...");
    expect(output()).toBe("  [turn 3] Verifying...\n");
  });

  it("output writes raw text with trailing newline", () => {
    const { logger, output } = createBufferLogger();
    logger.output("some worker output");
    expect(output()).toBe("some worker output\n");
  });

  it("output does not double newline", () => {
    const { logger, output } = createBufferLogger();
    logger.output("already has newline\n");
    expect(output()).toBe("already has newline\n");
  });

  it("blank writes empty line", () => {
    const { logger, output } = createBufferLogger();
    logger.blank();
    expect(output()).toBe("\n");
  });
});
