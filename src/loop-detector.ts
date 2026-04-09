import { createHash } from "node:crypto";

const TEXT_RE = /"text":"((?:[^"\\]|\\.)*)"/g;

export function extractText(output: string): string {
  const parts: string[] = [];
  for (const match of output.matchAll(TEXT_RE)) {
    parts.push(match[1]);
  }
  return parts.length > 0 ? parts.join("\n") : output;
}

export function contentHash(text: string): string {
  return createHash("md5").update(extractText(text)).digest("hex");
}

export class LoopDetector {
  private hashes: string[] = [];
  private threshold: number;

  constructor(threshold: number) {
    this.threshold = threshold;
  }

  record(output: string): void {
    this.hashes.push(contentHash(output));
  }

  isLooping(): boolean {
    const count = this.hashes.length;
    if (count < this.threshold) return false;

    const latest = this.hashes[count - 1];
    let matches = 0;
    for (let i = count - this.threshold; i < count; i++) {
      if (this.hashes[i] === latest) matches++;
    }
    return matches >= this.threshold;
  }

  reset(): void {
    this.hashes = [];
  }
}
