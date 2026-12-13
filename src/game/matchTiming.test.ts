import { afterEach, describe, expect, it, vi } from "vitest";
import { createMatchTiming, elapsedMatchTimeMs, finishMatchTiming, isMatchTiming } from "./matchTiming";

describe("match timing primitives", () => {
  afterEach(() => vi.useRealTimers());

  it("creates ISO timestamp metadata with an optional, non-enforced limit", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T12:00:00.000Z"));

    expect(createMatchTiming({ timeLimitMs: 90_000 })).toEqual({
      startedAt: "2026-12-13T12:00:00.000Z",
      endedAt: null,
      timeLimitMs: 90_000,
      playTimeMs: null
    });
  });

  it("closes timing once and reports elapsed wall-clock time", () => {
    const timing = {
      startedAt: "2026-12-13T12:00:00.000Z",
      endedAt: null,
      timeLimitMs: null,
      playTimeMs: null
    };

    expect(finishMatchTiming(timing, new Date("2026-12-13T12:00:12.345Z"))).toEqual({
      ...timing,
      endedAt: "2026-12-13T12:00:12.345Z"
    });
    expect(finishMatchTiming({ ...timing, endedAt: "2026-12-13T12:00:10.000Z" }, new Date("2026-12-13T12:00:12.345Z")).endedAt)
      .toBe("2026-12-13T12:00:10.000Z");
    expect(elapsedMatchTimeMs(timing, new Date("2026-12-13T12:00:12.345Z"))).toBe(12_345);
    expect(elapsedMatchTimeMs({ ...timing, endedAt: "2026-12-13T12:00:10.000Z" })).toBe(10_000);
  });

  it("returns no duration for legacy timing without a start timestamp", () => {
    expect(elapsedMatchTimeMs({ startedAt: null, endedAt: null, timeLimitMs: null, playTimeMs: null })).toBeNull();
  });

  it.each([
    "Dec 13 2026",
    "2026/12/13",
    "2026-02-30T12:00:00.000Z",
    "2026-12-13T12:00:00Z"
  ])("rejects non-canonical or invalid timestamp %s", startedAt => {
    expect(isMatchTiming({ startedAt, endedAt: null, timeLimitMs: null, playTimeMs: null })).toBe(false);
  });

  it.each([
    { startedAt: "not-a-date", endedAt: null, timeLimitMs: null, playTimeMs: null },
    { startedAt: "2026-12-13T12:00:00.000Z", endedAt: "2026-12-13T11:59:59.000Z", timeLimitMs: null, playTimeMs: null },
    { startedAt: "2026-12-13T12:00:00.000Z", endedAt: null, timeLimitMs: 0, playTimeMs: null },
    { startedAt: "2026-12-13T12:00:00.000Z", endedAt: null, timeLimitMs: null, playTimeMs: -1 }
  ])("rejects invalid timing metadata: %o", timing => {
    expect(isMatchTiming(timing)).toBe(false);
  });
});
