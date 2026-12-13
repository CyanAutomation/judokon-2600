/** Timing metadata carried by a match and serialized with its API representation. */
export interface MatchTiming {
  /** Canonical ISO 8601 UTC timestamp, or null when migrated from an older session. */
  startedAt: string | null;
  /** Set when gameplay reaches its terminal state. */
  endedAt: string | null;
  /** Informational match limit in milliseconds; no timeout behavior is implied. */
  timeLimitMs: number | null;
  /** Reserved for future accumulated active time across pause/resume intervals. */
  playTimeMs: number | null;
}

export interface CreateMatchTimingOptions {
  startedAt?: Date | string;
  timeLimitMs?: number | null;
}

/** Create a fresh timing record. New matches start when the match state is created. */
export function createMatchTiming(options: CreateMatchTimingOptions = {}): MatchTiming {
  const timeLimitMs = options.timeLimitMs ?? null;
  if (timeLimitMs !== null && (!Number.isSafeInteger(timeLimitMs) || timeLimitMs <= 0)) {
    throw new Error("timeLimitMs must be a positive safe integer or null");
  }

  const start = options.startedAt ?? new Date();
  const startedAt = start instanceof Date ? start.toISOString() : start;
  if (!isTimestamp(startedAt)) throw new Error("startedAt must be a valid timestamp");

  return { startedAt, endedAt: null, timeLimitMs, playTimeMs: null };
}

/** Close a match timing record once, retaining the first terminal timestamp. */
export function finishMatchTiming(timing: MatchTiming, endedAt = new Date()): MatchTiming {
  if (timing.endedAt !== null) return timing;
  const endedAtValue = endedAt.toISOString();
  const startedAtMs = timing.startedAt === null ? null : Date.parse(timing.startedAt);
  const endedAtMs = Date.parse(endedAtValue);
  return {
    ...timing,
    endedAt: startedAtMs !== null && endedAtMs < startedAtMs
      ? new Date(startedAtMs).toISOString()
      : endedAtValue
  };
}

/** Return wall-clock duration for a running or completed match, if its start is known. */
export function elapsedMatchTimeMs(timing: MatchTiming, now = new Date()): number | null {
  if (timing.startedAt === null) return null;
  const start = Date.parse(timing.startedAt);
  const end = timing.endedAt === null ? now.getTime() : Date.parse(timing.endedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, end - start);
}

/** Validate timing metadata received from storage or an API. */
export function isMatchTiming(value: unknown): value is MatchTiming {
  if (!isRecord(value)) return false;
  const { startedAt, endedAt, timeLimitMs, playTimeMs } = value;
  if (startedAt !== null && !isTimestamp(startedAt)) return false;
  if (endedAt !== null && !isTimestamp(endedAt)) return false;
  if (timeLimitMs !== null && (!Number.isSafeInteger(timeLimitMs) || (timeLimitMs as number) <= 0)) return false;
  if (playTimeMs !== null && (!Number.isSafeInteger(playTimeMs) || (playTimeMs as number) < 0)) return false;
  if (startedAt !== null && endedAt !== null && Date.parse(endedAt as string) < Date.parse(startedAt as string)) return false;
  return true;
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const timestamp = new Date(value);
  return Number.isFinite(timestamp.getTime()) && timestamp.toISOString() === value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
