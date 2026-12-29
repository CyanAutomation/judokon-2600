import type { Judoka } from "./api/types";
import type { GameMode, Match, MatchResult } from "./game/game";
import { parseSavedMatch, stringifySavedMatch } from "./game/session";
import type { TacticalAssessment } from "./game/tacticalAssessment";
import { createEmptyPlayerProfile, type MatchProgressionSummary, type PlayerProfile } from "./game/progression";

const SAVED_MATCH_KEY = "judokon.activeMatch.v1";

export type Division = "absolute" | "weight";
export type SetupStep = "mode" | "division" | "weight" | "length";
export type History = Pick<MatchResult, "outcome" | "stat"> & {
  roundNumber: number;
  /** Per-round details stay in memory so the established version 1 session format remains stable. */
  playerValue?: number;
  opponentValue?: number;
  opponentName?: string;
};

/**
 * Game state container - holds all game state in one place
 */
export interface GameState {
  match: Match | null;
  result: MatchResult | null;
  /** Optional, non-persisted tactical signals from a completed match. */
  tacticalAssessment: TacticalAssessment | null;
  /** Optional-service feedback; never a blocking game error or saved session field. */
  tacticalIssue?: string;
  pendingStat: string | null;
  activeSeed: string;
  activeWeight: string | undefined;
  drawBuffer: Judoka[];
  target: number;
  lengthIndex: number;
  busy: boolean;
  errorMessage: string;
  history: History[];
  /** Unique identity for one new game; separate from its deterministic replay seed. */
  matchId: string | null;
  /** Player-profile generation captured when the current game started. */
  profileEpoch: string | null;
  playerProfile: PlayerProfile;
  progressionStatus: "available" | "unavailable" | "limit-reached";
  matchProgression: MatchProgressionSummary | null;
  division: Division;
  mode: GameMode;
  weight: string;
  replaySeed: string;
  seedMessage: string;
  /** The active stage of the compact pre-match setup flow. */
  setupStep?: SetupStep;
  /** Cursor position in the active terminal menu; changing it does not commit a choice. */
  setupCursor?: number;
  /** Footer seed-dialog state is kept separate from the committed replay seed. */
  seedModalOpen?: boolean;
  seedDraft?: string;
  /** Native confirmation dialog for clearing only local player progression. */
  resetProgressionOpen?: boolean;
  /** Ephemeral install affordances; these are never written to sessionStorage. */
  installPromptAvailable?: boolean;
  iosInstallHint?: boolean;
}

/**
 * Create initial game state
 */
export function createGameState(): GameState {
  const division: Division = localStorage.getItem("judokon.divisionMode") === "weight" ? "weight" : "absolute";
  const mode: GameMode = localStorage.getItem("judokon.gameMode") === "champion" ? "champion" : "classic";
  const weight = localStorage.getItem("judokon.weightClass") ?? "random";

  return {
    match: null,
    result: null,
    tacticalAssessment: null,
    pendingStat: null,
    activeSeed: "",
    activeWeight: undefined,
    drawBuffer: [],
    target: 3,
    lengthIndex: 0,
    busy: false,
    errorMessage: "",
    history: [],
    matchId: null,
    profileEpoch: null,
    playerProfile: createEmptyPlayerProfile(),
    progressionStatus: "available",
    matchProgression: null,
    division,
    mode,
    weight,
    replaySeed: "",
    seedMessage: "",
    setupStep: "mode",
    setupCursor: mode === "champion" ? 1 : 0,
    seedModalOpen: false,
    seedDraft: "",
  };
}

/**
 * Persist user preferences to localStorage
 */
export function persistPreferences(state: GameState): void {
  localStorage.setItem("judokon.divisionMode", state.division);
  localStorage.setItem("judokon.gameMode", state.mode);
  localStorage.setItem("judokon.weightClass", state.weight);
}

/**
 * Clear saved match from sessionStorage
 */
export function clearSavedMatch(): void {
  sessionStorage.removeItem(SAVED_MATCH_KEY);
}

/**
 * Save current game state to sessionStorage
 */
export function saveGameState(state: GameState): void {
  if (!state.match || state.pendingStat) return;
  sessionStorage.setItem(
    SAVED_MATCH_KEY,
    stringifySavedMatch({
      version: 2,
      matchId: state.matchId,
      profileEpoch: state.profileEpoch,
      match: state.match,
      result: state.result,
      history: state.history.map(({ outcome, stat, roundNumber }) => ({ outcome, stat, roundNumber })),
      activeSeed: state.activeSeed,
      activeWeight: state.activeWeight,
      drawBuffer: state.drawBuffer,
    })
  );
}

/**
 * Load saved game state from sessionStorage
 */
export function loadSavedGameState(): Partial<GameState> | null {
  const saved = parseSavedMatch(sessionStorage.getItem(SAVED_MATCH_KEY));
  if (!saved) return null;

  return {
    match: saved.match,
    result: saved.result,
    history: saved.history,
    matchId: saved.matchId,
    profileEpoch: saved.profileEpoch,
    activeSeed: saved.activeSeed,
    activeWeight: saved.activeWeight,
    drawBuffer: saved.drawBuffer,
  };
}
