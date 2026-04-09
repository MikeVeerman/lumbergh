import { describe, it, expect } from "vitest";
import { contentHash, LoopDetector } from "../../src/loop-detector.js";

describe("contentHash", () => {
  it("returns consistent hex string for same input", () => {
    expect(contentHash("hello")).toBe(contentHash("hello"));
  });

  it("returns different strings for different inputs", () => {
    expect(contentHash("hello")).not.toBe(contentHash("world"));
  });

  it("returns a 32-char hex string", () => {
    expect(contentHash("test")).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("LoopDetector", () => {
  it("returns false with fewer entries than threshold", () => {
    const ld = new LoopDetector(3);
    ld.record("same");
    ld.record("same");
    expect(ld.isLooping()).toBe(false);
  });

  it("returns true after N identical consecutive outputs", () => {
    const ld = new LoopDetector(3);
    ld.record("same");
    ld.record("same");
    ld.record("same");
    expect(ld.isLooping()).toBe(true);
  });

  it("returns false when outputs differ", () => {
    const ld = new LoopDetector(3);
    ld.record("a");
    ld.record("b");
    ld.record("c");
    expect(ld.isLooping()).toBe(false);
  });

  it("returns false when identical outputs are non-consecutive", () => {
    const ld = new LoopDetector(3);
    ld.record("same");
    ld.record("different");
    ld.record("same");
    expect(ld.isLooping()).toBe(false);
  });

  it("detects loop after varied then repeated outputs", () => {
    const ld = new LoopDetector(3);
    ld.record("a");
    ld.record("b");
    ld.record("c");
    ld.record("c");
    ld.record("c");
    expect(ld.isLooping()).toBe(true);
  });

  it("works with threshold of 1", () => {
    const ld = new LoopDetector(1);
    ld.record("anything");
    expect(ld.isLooping()).toBe(true);
  });

  it("works with threshold of 5", () => {
    const ld = new LoopDetector(5);
    for (let i = 0; i < 4; i++) ld.record("same");
    expect(ld.isLooping()).toBe(false);
    ld.record("same");
    expect(ld.isLooping()).toBe(true);
  });

  it("reset clears the history", () => {
    const ld = new LoopDetector(3);
    ld.record("same");
    ld.record("same");
    ld.record("same");
    expect(ld.isLooping()).toBe(true);
    ld.reset();
    expect(ld.isLooping()).toBe(false);
  });

  it("stops detecting after reset even with new entries", () => {
    const ld = new LoopDetector(3);
    ld.record("same");
    ld.record("same");
    ld.record("same");
    ld.reset();
    ld.record("same");
    expect(ld.isLooping()).toBe(false);
  });
});
