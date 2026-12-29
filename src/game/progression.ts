import type { Match } from "./game";

export type MatchWinner = "player" | "opponent" | "draw";

export interface CompletedMatchInput {
  matchId: string;
  /** Profile generation captured when the match started. */
  profileEpoch: string | null;
  target: number;
  scores: { player: number; opponent: number };
  winner: MatchWinner;
}

export interface MatchReward {
  completionXp: number;
  roundWins: number;
  roundWinXp: number;
  victoryBonusXp: number;
  totalXp: number;
}

export interface PlayerProfile {
  /** Internal generation used to prevent pre-reset sessions from restoring progress. */
  epoch: string | null;
  totalXp: number;
  completedMatches: number;
  wins: number;
  losses: number;
  draws: number;
  /** Wins divided by completed matches; a draw or loss remains in the denominator. */
  winRate: number | null;
  currentMatchWinStreak: number;
  bestMatchWinStreak: number;
}

export interface ProgressionSnapshot {
  status: "available" | "unavailable";
  profile: PlayerProfile;
}

export type ProgressionRecordStatus = "recorded" | "already-recorded" | "stale-profile" | "invalid-input" | "unavailable" | "limit-reached";

export interface ProgressionRecordResult {
  status: ProgressionRecordStatus;
  profile: PlayerProfile;
  reward: MatchReward | null;
}

export interface ProgressionStore {
  read(): ProgressionSnapshot;
  recordCompletedMatch(match: CompletedMatchInput): ProgressionRecordResult;
  reset(): ProgressionSnapshot;
}

export interface ProgressionStoreOptions {
  /** Injectable for deterministic store tests. */
  now?: () => number;
  /** Injectable to exercise reset semantics without a global crypto implementation. */
  createId?: () => string;
  /** Local storage has no compare-and-swap; this cap keeps outcome records bounded. */
  maxRecords?: number;
}

export interface MatchProgressionSummary {
  status: ProgressionRecordStatus;
  reward: MatchReward | null;
  totalXp: number;
}

export const PROGRESSION_EPOCH_KEY = "judokon.playerProgression.epoch.v1";
export const PROGRESSION_STORAGE_PREFIX = "judokon.playerProgression.";
const PROGRESSION_RECORD_PREFIX = "judokon.playerProgression.match.v1:";
const INITIAL_EPOCH = "initial";
const DEFAULT_MAX_RECORDS = 5000;

interface StoredMatchRecord {
  version: 1;
  epoch: string;
  matchId: string;
  winner: MatchWinner;
  completedAt: number;
  reward: MatchReward;
}

export function createEmptyPlayerProfile(epoch: string | null = null): PlayerProfile {
  return {
    epoch,
    totalXp: 0,
    completedMatches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    winRate: null,
    currentMatchWinStreak: 0,
    bestMatchWinStreak: 0
  };
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}

let matchIdSequence = 0;

/** Gives every newly started game a fresh ID, including replays with the same seed. */
export function createMatchId(): string {
  matchIdSequence += 1;
  return `${newId()}-${Date.now().toString(36)}-${matchIdSequence.toString(36)}`;
}

/** Calculate XP from the completed match score without reading or mutating state. */
export function calculateMatchReward(match: Pick<CompletedMatchInput, "target" | "scores" | "winner">): MatchReward {
  if (!Number.isInteger(match.target) || match.target < 1) throw new Error("target must be a positive integer");
  for (const value of [match.scores.player, match.scores.opponent]) {
    if (!Number.isInteger(value) || value < 0) throw new Error("match scores must be non-negative integers");
  }
  const calculatedWinner: MatchWinner = match.scores.player === match.scores.opponent
    ? "draw"
    : match.scores.player > match.scores.opponent ? "player" : "opponent";
  if (match.winner !== calculatedWinner) throw new Error("winner must match the completed score");

  const completionXp = 5;
  const roundWins = match.scores.player;
  const roundWinXp = roundWins * 10;
  const victoryBonusXp = match.winner === "player" ? match.target * 5 : 0;
  return { completionXp, roundWins, roundWinXp, victoryBonusXp, totalXp: completionXp + roundWinXp + victoryBonusXp };
}

function isWinner(value: unknown): value is MatchWinner {
  return value === "player" || value === "opponent" || value === "draw";
}

function validatedCompletion(value: unknown): { input: CompletedMatchInput; reward: MatchReward } | null {
  try {
    if (!value || typeof value !== "object") return null;
    const input = value as Partial<CompletedMatchInput>;
    if (typeof input.matchId !== "string" || !input.matchId.trim()) return null;
    if (input.profileEpoch !== null && (typeof input.profileEpoch !== "string" || !input.profileEpoch)) return null;
    const reward = calculateMatchReward(input as CompletedMatchInput);
    return { input: input as CompletedMatchInput, reward };
  } catch {
    return null;
  }
}

function isReward(value: unknown): value is MatchReward {
  if (!value || typeof value !== "object") return false;
  const reward = value as Record<string, unknown>;
  return ["completionXp", "roundWins", "roundWinXp", "victoryBonusXp", "totalXp"].every(key =>
    typeof reward[key] === "number" && Number.isInteger(reward[key]) && (reward[key] as number) >= 0
  );
}

function hasRecordIdentity(record: Record<string, unknown>): boolean {
  return record.version === 1 && typeof record.epoch === "string" &&
    typeof record.matchId === "string" && isWinner(record.winner);
}

function hasRecordTimestamp(record: Record<string, unknown>): boolean {
  return typeof record.completedAt === "number" && Number.isFinite(record.completedAt);
}

function parseRecord(value: string | null): StoredMatchRecord | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (!hasRecordIdentity(record) || !hasRecordTimestamp(record) || !isReward(record.reward)) return null;
    return record as unknown as StoredMatchRecord;
  } catch {
    return null;
  }
}

function compareRecords(first: StoredMatchRecord, second: StoredMatchRecord): number {
  return first.completedAt - second.completedAt || first.matchId.localeCompare(second.matchId);
}

function profileFrom(epoch: string, records: StoredMatchRecord[]): PlayerProfile {
  const ordered = records.toSorted(compareRecords);
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let totalXp = 0;
  let currentMatchWinStreak = 0;
  let bestMatchWinStreak = 0;

  for (const record of ordered) {
    totalXp += record.reward.totalXp;
    if (record.winner === "player") {
      wins += 1;
      currentMatchWinStreak += 1;
      bestMatchWinStreak = Math.max(bestMatchWinStreak, currentMatchWinStreak);
    } else {
      if (record.winner === "opponent") losses += 1;
      else draws += 1;
      currentMatchWinStreak = 0;
    }
  }

  const completedMatches = ordered.length;
  return {
    epoch,
    totalXp,
    completedMatches,
    wins,
    losses,
    draws,
    winRate: completedMatches ? wins / completedMatches : null,
    currentMatchWinStreak,
    bestMatchWinStreak
  };
}

function recordKey(epoch: string, matchId: string): string {
  return `${PROGRESSION_RECORD_PREFIX}${encodeURIComponent(epoch)}:${encodeURIComponent(matchId)}`;
}

function storedRecordKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(PROGRESSION_RECORD_PREFIX)) keys.push(key);
  }
  return keys;
}

function nextEpoch(previous: string, createId: () => string, now: () => number): string {
  const generated = createId();
  return generated && generated !== previous ? generated : `${previous}-${now().toString(36)}-reset`;
}

function removeStoredRecords(storage: Storage, keys: string[]): void {
  for (const key of keys) {
    try { storage.removeItem(key); } catch { /* The epoch change already makes old records inactive. */ }
  }
}

export function createProgressionStore(
  storage: Storage | null = browserStorage(),
  options: ProgressionStoreOptions = {}
): ProgressionStore {
  const now = options.now ?? Date.now;
  const createIdForReset = options.createId ?? newId;
  const maxRecords = options.maxRecords ?? DEFAULT_MAX_RECORDS;

  function currentEpoch(): string {
    return storage?.getItem(PROGRESSION_EPOCH_KEY) ?? INITIAL_EPOCH;
  }

  function recordsFor(epoch: string): StoredMatchRecord[] {
    if (!storage) return [];
    const records: StoredMatchRecord[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key?.startsWith(PROGRESSION_RECORD_PREFIX)) continue;
      const record = parseRecord(storage.getItem(key));
      if (record?.epoch === epoch && key === recordKey(record.epoch, record.matchId)) records.push(record);
    }
    return records;
  }

  function read(): ProgressionSnapshot {
    if (!storage) return { status: "unavailable", profile: createEmptyPlayerProfile(null) };
    try {
      const epoch = currentEpoch();
      return { status: "available", profile: profileFrom(epoch, recordsFor(epoch)) };
    } catch {
      return { status: "unavailable", profile: createEmptyPlayerProfile(null) };
    }
  }

  function recordCompletedMatch(match: CompletedMatchInput): ProgressionRecordResult {
    const validated = validatedCompletion(match);
    if (!validated) return { status: "invalid-input", profile: read().profile, reward: null };
    if (!storage) return { status: "unavailable", profile: createEmptyPlayerProfile(null), reward: null };

    try {
      const validMatch = validated.input;
      const reward = validated.reward;
      const epoch = currentEpoch();
      const before = read();
      if (validMatch.profileEpoch !== epoch) return { status: "stale-profile", profile: before.profile, reward: null };
      const key = recordKey(epoch, validMatch.matchId);
      const existing = parseRecord(storage.getItem(key));
      if (existing?.epoch === epoch && existing.matchId === validMatch.matchId) {
        return { status: "already-recorded", profile: before.profile, reward: existing.reward };
      }
      const records = recordsFor(epoch);
      if (records.length >= maxRecords) return { status: "limit-reached", profile: before.profile, reward: null };

      const record: StoredMatchRecord = {
        version: 1,
        epoch,
        matchId: validMatch.matchId,
        winner: validMatch.winner,
        completedAt: now(),
        reward
      };
      storage.setItem(key, JSON.stringify(record));
      return { status: "recorded", profile: profileFrom(epoch, [...records, record]), reward };
    } catch {
      return { status: "unavailable", profile: read().profile, reward: null };
    }
  }

  function reset(): ProgressionSnapshot {
    if (!storage) return { status: "unavailable", profile: createEmptyPlayerProfile(null) };
    try {
      const oldKeys = storedRecordKeys(storage);
      const oldEpoch = currentEpoch();
      const epoch = nextEpoch(oldEpoch, createIdForReset, now);
      storage.setItem(PROGRESSION_EPOCH_KEY, epoch);
      removeStoredRecords(storage, oldKeys);
      return { status: "available", profile: createEmptyPlayerProfile(epoch) };
    } catch {
      // A failed epoch switch means reset did not complete. Preserve any readable
      // profile, but surface the storage failure so the UI does not imply success.
      return { status: "unavailable", profile: read().profile };
    }
  }

  return { read, recordCompletedMatch, reset };
}

/** Build one completion record from the authoritative terminal game state. */
export function recordFinishedMatch(
  store: ProgressionStore,
  matchId: string | null,
  profileEpoch: string | null,
  match: Match | null
): MatchProgressionSummary | null {
  if (matchId === null || profileEpoch === null || !match || match.phase !== "matchOver" || !match.winner) return null;
  const result = store.recordCompletedMatch({
    matchId,
    profileEpoch,
    target: match.target,
    scores: match.scores,
    winner: match.winner
  });
  return { status: result.status, reward: result.reward, totalXp: result.profile.totalXp };
}
