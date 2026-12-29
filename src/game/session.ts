import { STAT_KEYS, type Judoka, type StatKey } from "../api/types";
import { isJudoka } from "../api/validation";
import type { Match, MatchResult, Outcome, Phase } from "./game";
import { isMatchTiming } from "./matchTiming";

export interface SavedHistoryItem { outcome: Outcome; stat: StatKey; roundNumber: number; }
export interface SavedMatch {
  version: 2;
  /** Null for a legacy completed match or a run started while storage was unavailable. */
  matchId: string | null;
  profileEpoch: string | null;
  match: Match | null;
  result: MatchResult | null;
  history: SavedHistoryItem[];
  activeSeed: string;
  activeWeight?: string;
  drawBuffer: Judoka[];
}

const outcomes = new Set<Outcome>(["player", "opponent", "draw"]);
const phases = new Set<Phase>(["selecting", "awaitingNext", "matchOver"]);

/**
 * Validation schema for Match objects
 */
const matchSchema = {
  player: isJudoka,
  opponent: isJudoka,
  target: (v: unknown) => Number.isInteger(v),
  matchNumber: (v: unknown) => Number.isInteger(v),
  mode: (v: unknown) => v === "classic" || v === "champion",
  timing: (v: unknown) => v === undefined || v === null || isMatchTiming(v),
  phase: (v: unknown) => typeof v === "string" && phases.has(v as Phase),
  winner: (v: unknown) => v === null || outcomes.has(v as Outcome),
  scores: (v: unknown) => {
    if (!v || typeof v !== "object") return false;
    const scores = v as Record<string, unknown>;
    return typeof scores.player === "number" && typeof scores.opponent === "number";
  }
};

/**
 * Validates a value against a schema object
 */
function validateSchema(value: unknown, schema: Record<string, (v: unknown) => boolean>): boolean {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return Object.entries(schema).every(([key, validator]) => validator(candidate[key]));
}

function isMatch(value: unknown): value is Match {
  return validateSchema(value, matchSchema);
}

function normalizeMatch(value: Match): Match {
  // Version 1 sessions predate timing metadata. Preserve them with unknown timing
  // instead of inventing a start time or resetting an elapsed clock on reload.
  return value.timing === undefined ? { ...value, timing: null } : value;
}

function isMatchOrNull(value: unknown): value is Match | null {
  return value === null || isMatch(value);
}

/**
 * Validation schema for SavedHistoryItem
 */
const historyItemSchema = {
  outcome: (v: unknown) => outcomes.has(v as Outcome),
  stat: (v: unknown) => STAT_KEYS.includes(v as StatKey),
  roundNumber: (v: unknown) => Number.isInteger(v)
};

const resultSchema = {
  match: isMatch,
  outcome: (v: unknown) => outcomes.has(v as Outcome),
  stat: (v: unknown) => STAT_KEYS.includes(v as StatKey),
  playerValue: (v: unknown) => typeof v === "number" && Number.isFinite(v),
  opponentValue: (v: unknown) => typeof v === "number" && Number.isFinite(v)
};

function isMatchResult(value: unknown): value is MatchResult {
  return validateSchema(value, resultSchema);
}

function isHistory(value: unknown): value is SavedHistoryItem[] {
  if (!Array.isArray(value)) return false;
  return value.every(item => validateSchema(item, historyItemSchema));
}

export function stringifySavedMatch(value: SavedMatch): string { return JSON.stringify(value); }

/**
 * Validation schema for SavedMatch
 */
const savedMatchSchema = {
  version: (v: unknown) => v === 1 || v === 2,
  matchId: (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.length > 0),
  profileEpoch: (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.length > 0),
  match: isMatchOrNull,
  result: (v: unknown) => v === null || isMatchResult(v),
  history: isHistory,
  activeSeed: (v: unknown) => typeof v === "string",
  activeWeight: (v: unknown) => (v === undefined || typeof v === "string") as boolean,
  drawBuffer: (v: unknown) => (Array.isArray(v) && v.every(isJudoka)) as boolean
};

export function parseSavedMatch(value: string | null): SavedMatch | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!validateSchema(parsed, savedMatchSchema)) return null;
    const candidate = parsed as unknown as SavedMatch & { version: 1 | 2 };
    if (candidate.version === 2 && !candidate.matchId && candidate.profileEpoch) return null;
    const saved: SavedMatch = {
      ...candidate,
      version: 2,
      matchId: candidate.version === 2 ? candidate.matchId ?? null : null,
      profileEpoch: candidate.version === 2 ? candidate.profileEpoch ?? null : null
    };
    return {
      ...saved,
      match: saved.match ? normalizeMatch(saved.match) : null,
      result: saved.result ? { ...saved.result, match: normalizeMatch(saved.result.match) } : null
    };
  } catch { return null; }
}
