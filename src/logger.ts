import type { Logger as LoggerInterface } from "./types.js";

export class ConsoleLogger implements LoggerInterface {
  private stream: { write(s: string): void };

  constructor(stream?: { write(s: string): void }) {
    this.stream = stream ?? process.stdout;
  }

  banner(text: string): void {
    this.stream.write(`\n  ╔══════════════════════════════════════╗\n`);
    this.stream.write(`  ║  lumbergh: ${text.slice(0, 24).padEnd(24)}  ║\n`);
    this.stream.write(`  ╚══════════════════════════════════════╝\n\n`);
  }

  stage(text: string): void {
    const line = `─── ${text} ${"─".repeat(Math.max(0, 40 - text.length))}`;
    this.stream.write(`\n${line}\n\n`);
  }

  status(text: string): void {
    this.stream.write(`  ${text}\n`);
  }

  error(text: string): void {
    this.stream.write(`  ERROR: ${text}\n`);
  }

  turn(n: number, text: string): void {
    this.stream.write(`  [turn ${n}] ${text}\n`);
  }

  output(text: string): void {
    this.stream.write(text);
    if (!text.endsWith("\n")) {
      this.stream.write("\n");
    }
  }

  blank(): void {
    this.stream.write("\n");
  }
}
