/**
 * Game State Orchestration Functions
 *
 * Pure orchestration logic for state transitions, API calls, and side effects.
 * These functions manage game flow (start, draw, next, resolve) and persist state.
 * Separated from rendering to enable testing and reusability.
 */

import { BudokonClient } from "../api/budokon";
import { type Judoka, type StatKey } from "../api/types";
import { createMatch, nextMatch, selectStat, type Match } from "./game";
import { outcomeBeep } from "../audio";
import { clearSavedMatch, persistPreferences, saveGameState, type GameState, type SetupStep } from "../state";
import { weights, lengths } from "../ui/constants";
import { getSoundEnabled, setSoundEnabledPersisted } from "../ui/helpers/soundStorage";
import { extractTacticalFeatures, type TacticalAssessmentResult } from "./tacticalAssessment";

import type { Notice } from "../ui/noticeTypes";
import { tacticalMessages } from "../ui/tacticalMessages";
import { OFFLINE_DRAW_MESSAGE, OFFLINE_NEXT_ROUND_MESSAGE } from "../ui/offlineRecovery";
import { createMatchId, createProgressionStore, recordFinishedMatch, type ProgressionStore } from "./progression";

const DRAW_BUFFER_SIZE = 6;
export const MATCH_RESOLUTION_DELAY_MS = 650;
let defaultProgressionStore: ProgressionStore | undefined;
let nextOperationId = 0;
const currentOperations = new WeakMap<GameState, number>();
const copyOperations = new WeakMap<GameState, symbol>();

function beginOperation(state: GameState): number {
  const operationId = ++nextOperationId;
  currentOperations.set(state, operationId);
  return operationId;
}

function isCurrentOperation(state: GameState, operationId: number): boolean {
  return currentOperations.get(state) === operationId;
}

function getProgressionStore(deps: OrchestratorDeps): ProgressionStore {
  if (deps.progressionStore) return deps.progressionStore;
  defaultProgressionStore ??= createProgressionStore();
  return defaultProgressionStore;
}

/** Select a supported weight class deterministically from a replay seed. */
export function selectWeightForSeed(seed: string): (typeof weights)[number] {
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return weights[hash % weights.length];
}

/**
 * Dependencies passed to orchestration functions
 * Allows mocking in tests
 */
export interface OrchestratorDeps {
  client: BudokonClient;
  render: () => void;
  onMatchReady?: () => void;
  notify?: (notice: Notice) => void;
  clearNotices?: () => void;
  renderTactical?: () => void;
  viewTactics?: () => void;
  assessTactics?: (features: ReturnType<typeof extractTacticalFeatures>) => Promise<TacticalAssessmentResult>;
  progressionStore?: ProgressionStore;
}

/**
 * Draw a batch of judoka from the API
 * Handles fallback to minimum count if no compatible fighters available
 */
async function drawBatch(
  seed: string,
  count: number,
  minimum: number,
  state: GameState,
  client: BudokonClient,
  exclude?: string[]
): Promise<Judoka[]> {
  try {
    return await client.drawBatch(seed, count, state.activeWeight, exclude);
  } catch (error) {
    if (count > minimum && error instanceof Error && error.message.startsWith("No compatible")) {
      return client.drawBatch(seed, minimum, state.activeWeight, exclude);
    }
    throw error;
  }
}

/**
 * Initialize a new match
 * Resets game state, draws initial fighters, persists preferences
 */
export async function start(
  state: GameState,
  deps: OrchestratorDeps,
  points = state.target,
  seed?: string
): Promise<void> {
  if (state.busy) return;

  const operationId = beginOperation(state);
  const progressionStore = getProgressionStore(deps);
  const progression = progressionStore.read();
  const activeSeed = (seed ?? state.replaySeed.trim()) || crypto.randomUUID();
  state.target = points;
  state.lengthIndex = lengths.indexOf(points as (typeof lengths)[number]);
  state.activeSeed = activeSeed;

  state.activeWeight =
    state.division === "weight"
      ? state.weight === "random"
        ? selectWeightForSeed(state.activeSeed)
        : state.weight
      : undefined;

  state.pendingStat = null;
  state.matchId = createMatchId();
  state.profileEpoch = progression.status === "available" ? progression.profile.epoch : null;
  state.playerProfile = progression.profile;
  state.progressionStatus = progression.status;
  state.matchProgression = null;
  state.tacticalAssessment = null;
  state.tacticalIssue = "";
  state.history = [];
  state.result = null;
  state.drawBuffer = [];
  state.seedMessage = "";

  clearSavedMatch();
  persistPreferences(state);

  await draw(state, deps, operationId);
}

/**
 * Build error message from draw operation error
 */
function buildDrawErrorMessage(error: unknown, operation: "start" | "continue", wasOfflineAtRequestStart: boolean): string {
  if (error instanceof Error && error.message.startsWith("No compatible")) {
    return `${error.message}. Choose Absolute or another division.`;
  }
  if (error instanceof Error) {
    if ((wasOfflineAtRequestStart || !navigator.onLine) && error.message.startsWith("Unable to connect to the Budokon API")) {
      return operation === "start" ? OFFLINE_DRAW_MESSAGE : OFFLINE_NEXT_ROUND_MESSAGE;
    }
    if (/^(Budokon API|Unable to connect to the Budokon API|Too many draw requests)/.test(error.message)) {
      return error.message;
    }
    return `${error.message}. Check your connection and try again.`;
  }
  return "Unable to draw judoka. Please try again.";
}

/**
 * Draw initial match fighters
 * Called after match setup, handles loading and error states
 */
export async function draw(state: GameState, deps: OrchestratorDeps, operationId = beginOperation(state)): Promise<void> {
  state.busy = true;
  state.result = null;
  state.errorMessage = "";
  deps.render();
  deps.clearNotices?.();

  let wasOfflineAtRequestStart = false;
  try {
    // A setup change or a newer draw must not alter the request already in flight.
    const seed = state.activeSeed;
    const target = state.target;
    const mode = state.mode;
    const activeWeight = state.activeWeight;
    const operationState = { ...state, activeWeight };
    wasOfflineAtRequestStart = !navigator.onLine;
    const drawn = await drawBatch(seed, DRAW_BUFFER_SIZE, 2, operationState, deps.client);
    if (!isCurrentOperation(state, operationId)) return;
    const [a, b, ...remaining] = drawn;
    state.match = createMatch(a!, b!, target, 1, { player: 0, opponent: 0 }, mode);
    state.drawBuffer = remaining;
    saveGameState(state);
  } catch (e) {
    if (!isCurrentOperation(state, operationId)) return;
    state.match = null;
    state.drawBuffer = [];
    state.errorMessage = buildDrawErrorMessage(e, "start", wasOfflineAtRequestStart);
  } finally {
    if (isCurrentOperation(state, operationId)) {
      state.busy = false;
      deps.render();
      if (state.match) deps.onMatchReady?.();
    }
  }
}

/**
 * Prepare draw buffer for next match based on mode
 */
async function prepareNextDrawBuffer(
  drawBuffer: Judoka[],
  mode: "champion" | "standard",
  matchSeed: string,
  state: GameState,
  client: BudokonClient,
  excludeIds?: string[]
): Promise<Judoka[]> {
  if (mode === "champion") {
    if (!drawBuffer.length) {
      return [...await drawBatch(matchSeed, DRAW_BUFFER_SIZE - 1, 1, state, client, excludeIds)];
    }
  } else {
    if (drawBuffer.length < 2) {
      return [...await drawBatch(matchSeed, DRAW_BUFFER_SIZE, 2, state, client)];
    }
  }
  return drawBuffer;
}

/**
 * Advance to next round
 * For champion mode: keeps player, draws new opponent
 * For classic mode: draws two new fighters
 */
export async function next(state: GameState, match: Match, deps: OrchestratorDeps): Promise<void> {
  if (state.busy || state.match !== match || match.phase !== "awaitingNext") return;

  state.busy = true;
  state.result = null;
  state.errorMessage = "";
  deps.render();
  deps.clearNotices?.();

  let wasOfflineAtRequestStart = false;
  try {
    const matchSeed = `${state.activeSeed}:buffer:${match.matchNumber + 1}`;
    let drawBuffer = [...state.drawBuffer];
    wasOfflineAtRequestStart = !navigator.onLine;

    if (match.mode === "champion") {
      drawBuffer = await prepareNextDrawBuffer(
        drawBuffer,
        "champion",
        matchSeed,
        state,
        deps.client,
        [match.player.id, match.opponent.id]
      );
      state.match = nextMatch(match, match.player, drawBuffer.shift()!);
    } else {
      drawBuffer = await prepareNextDrawBuffer(drawBuffer, "standard", matchSeed, state, deps.client);
      state.match = nextMatch(match, drawBuffer.shift()!, drawBuffer.shift()!);
    }

    state.drawBuffer = drawBuffer;
    saveGameState(state);
  } catch (e) {
    state.errorMessage = buildDrawErrorMessage(e, "continue", wasOfflineAtRequestStart);
    saveGameState(state);
  } finally {
    state.busy = false;
    deps.render();
    if (state.match) deps.onMatchReady?.();
  }
}

/**
 * Resolve a stat selection
 * Applies 650ms delay for opponent animation, then calculates result
 */
export function resolve(state: GameState, _match: Match, stat: StatKey, deps: OrchestratorDeps): void {
  if (!state.match || state.match.phase !== "selecting" || state.pendingStat) return;

  const selectedMatch = state.match;
  const selectedMatchId = state.matchId;
  state.pendingStat = stat;
  deps.render();

  window.setTimeout(() => finishResolution(state, selectedMatch, selectedMatchId, stat, deps), MATCH_RESOLUTION_DELAY_MS);
}

function finishResolution(
  state: GameState,
  selectedMatch: Match,
  selectedMatchId: string | null,
  stat: StatKey,
  deps: OrchestratorDeps
): void {
  if (!state.match || state.match !== selectedMatch || state.matchId !== selectedMatchId || state.pendingStat !== stat) return;

  const result = selectStat(state.match, stat);
  state.result = result;
  state.match = result.match;
  state.history.push({
    outcome: result.outcome,
    stat,
    roundNumber: result.match.matchNumber,
    playerValue: result.playerValue,
    opponentValue: result.opponentValue,
    opponentName: `${result.match.opponent.firstname} ${result.match.opponent.surname}`.trim()
  });
  state.pendingStat = null;
  outcomeBeep(result.outcome);
  updateProgressionAfterResolution(state, deps);
  saveGameState(state);
  deps.render();
  requestOptionalTacticalAssessment(state, deps);
  focusResolutionAction();
}

function requestOptionalTacticalAssessment(state: GameState, deps: OrchestratorDeps): void {
  const completedMatch = state.match;
  if (!completedMatch || completedMatch.phase !== "matchOver" || !deps.assessTactics) return;
  const operationId = beginOperation(state);
  const features = extractTacticalFeatures(completedMatch.scores, state.history);
  const update = (result?: TacticalAssessmentResult) => applyTacticalAssessment(state, completedMatch, operationId, result, deps);
  // Optional network work never blocks deterministic resolution or steals focus.
  try {
    void deps.assessTactics(features).then(result => update(result), () => update());
  } catch { update(); }
}

function applyTacticalAssessment(
  state: GameState,
  completedMatch: Match,
  operationId: number,
  result: TacticalAssessmentResult | undefined,
  deps: OrchestratorDeps
): void {
  if (state.match !== completedMatch || !isCurrentOperation(state, operationId)) return;
  state.tacticalAssessment = result?.assessment ?? null;
  state.tacticalIssue = tacticalAssessmentIssue(result);
  (deps.renderTactical ?? deps.render)();
  notifyTacticalAssessmentReady(state, completedMatch, deps);
}

function tacticalAssessmentIssue(result: TacticalAssessmentResult | undefined): string {
  return !result || (!result.assessment && result.issue)
    ? "Optional Dojo notes are unavailable. Your match summary is still available."
    : "";
}

function notifyTacticalAssessmentReady(state: GameState, completedMatch: Match, deps: OrchestratorDeps): void {
  if (!tacticalMessages(completedMatch, state).length) return;
  deps.notify?.({
    key: "dojo-notes", message: "Dojo notes ready.", duration: 8000,
    ...(deps.viewTactics ? { action: { label: "View", run: deps.viewTactics } } : {})
  });
}

function focusResolutionAction(): void {
  const root = document.querySelector<HTMLDivElement>("#app");
  root?.querySelector<HTMLButtonElement>("#next, #replay")?.focus();
}

function updateProgressionAfterResolution(state: GameState, deps: OrchestratorDeps): void {
  if (!state.match || state.match.phase !== "matchOver") return;
  const progressionStore = getProgressionStore(deps);
  state.matchProgression = recordFinishedMatch(progressionStore, state.matchId, state.profileEpoch, state.match);
  const progression = progressionStore.read();
  state.playerProfile = progression.profile;
  if (state.matchProgression?.status === "limit-reached") state.progressionStatus = "limit-reached";
  else if (state.matchProgression?.status === "unavailable") state.progressionStatus = "unavailable";
  else state.progressionStatus = progression.status;
}

/**
 * Copy the current replay seed to clipboard
 * Uses transient success feedback and persistent manual-copy recovery
 */
export async function copyReplaySeed(state: GameState, deps: OrchestratorDeps): Promise<void> {
  const request = Symbol();
  copyOperations.set(state, request);
  const match = state.match;
  const seed = state.activeSeed;
  const operation = currentOperations.get(state);
  const isCurrent = () => copyOperations.get(state) === request && state.match === match && state.activeSeed === seed && currentOperations.get(state) === operation;
  try {
    await navigator.clipboard.writeText(seed);
    if (!isCurrent()) return;
    state.seedMessage = "";
    // Keep the disclosure, selection, and focused copy button intact.
    document.querySelector(".seed-message")?.remove();
    deps.notify?.({ key: "copy-seed", message: "Replay seed copied.", duration: 4000 });
  } catch {
    if (!isCurrent()) return;
    state.seedMessage = `Could not copy the replay seed "${seed}". Copy manually.`;
    // Update only the local feedback; never collapse the manual-copy disclosure.
    const tools = document.querySelector(".replay-tools");
    if (tools) {
      let feedback = tools.querySelector<HTMLElement>(".seed-message");
      if (!feedback) {
        feedback = document.createElement("p");
        feedback.className = "seed-message";
        feedback.setAttribute("role", "status");
        tools.append(feedback);
      }
      feedback.textContent = state.seedMessage;
    } else deps.render();
  }
}

function setupCursorForStep(state: GameState, step: SetupStep): number {
  switch (step) {
    case "mode":
      return state.mode === "champion" ? 1 : 0;
    case "division":
      return state.division === "weight" ? 1 : 0;
    case "length":
      return state.lengthIndex;
    case "weight":
      return 0;
  }
}

function setupFocusTarget(state: GameState, step: SetupStep): string {
  switch (step) {
    case "mode":
      return `#mode-${state.mode}`;
    case "division":
      return `#division-${state.division}`;
    case "weight":
      return "#weight-class";
    case "length":
      return `#length-${lengths[state.lengthIndex] ?? lengths[0]}`;
  }
}

/**
 * Clear game state and return to intro
 * Used when user quits or changes settings
 */
export function clearAndExit(state: GameState, deps: OrchestratorDeps): void {
  beginOperation(state);
  state.busy = false;
  state.match = null;
  state.matchId = null;
  state.profileEpoch = null;
  state.matchProgression = null;
  state.result = null;
  state.tacticalAssessment = null;
  state.tacticalIssue = "";
  state.pendingStat = null;
  state.errorMessage = "";
  state.history = [];
  state.drawBuffer = [];
  state.setupStep = "mode";
  state.setupCursor = setupCursorForStep(state, "mode");
  clearSavedMatch();
  deps.render();
  deps.clearNotices?.();
  document.querySelector<HTMLElement>(setupFocusTarget(state, "mode"))?.focus({ preventScroll: true });
}

/** Return to setup while offering a short undo window for the current run. */
export function requestQuit(state: GameState, deps: OrchestratorDeps): void {
  const snapshot: GameState = {
    ...state,
    pendingStat: null,
    busy: false,
    history: state.history.map(item => ({ ...item })),
    drawBuffer: [...state.drawBuffer]
  };

  clearAndExit(state, deps);
  const quitOperationId = currentOperations.get(state);
  deps.notify?.({
    key: "quit-match",
    message: "Match quit. Use Undo to resume.",
    duration: 8000,
    action: {
      label: "Undo quit",
      run: () => {
        if (currentOperations.get(state) !== quitOperationId) return;
        beginOperation(state);
        Object.assign(state, snapshot, { pendingStat: null, busy: false });
        persistPreferences(state);
        saveGameState(state);
        deps.render();
        document.querySelector<HTMLElement>("#game")?.focus({ preventScroll: true });
      }
    }
  });
}

/**
 * Update match length selection
 * Called when user selects match length in intro
 */
export function chooseLength(state: GameState, n: number, deps: OrchestratorDeps): void {
  state.target = n;
  state.lengthIndex = lengths.indexOf(n as (typeof lengths)[number]);
  deps.render();
  document.querySelector<HTMLInputElement>(`[data-length="${n}"]`)?.focus();
}

/**
 * Handle setup step transitions (mode, division, weight, length)
 * Updates step and cursor, renders, and focuses the appropriate element
 */
export function handleSetupStepClick(state: GameState, setupStep: SetupStep, deps: OrchestratorDeps): void {
  state.setupStep = setupStep;
  state.setupCursor = setupCursorForStep(state, setupStep);
  deps.render();
  document.querySelector<HTMLElement>(setupFocusTarget(state, setupStep))?.focus();
}

/**
 * Open the replay seed modal
 * Sets up draft and focuses the input field
 */
export function handleOpenSeedModal(state: GameState, deps: OrchestratorDeps): void {
  state.seedDraft = state.replaySeed;
  state.seedModalOpen = true;
  deps.render();
  document.querySelector<HTMLInputElement>("#replay-seed")?.focus();
}

/**
 * Close the replay seed modal without saving
 * Returns focus to the seed button
 */
export function handleCloseSeedModal(state: GameState, deps: OrchestratorDeps): void {
  state.seedModalOpen = false;
  deps.render();
  document.querySelector<HTMLButtonElement>("#seed-button")?.focus();
}

/**
 * Save the replay seed and close the modal
 * Trims the seed value and persists state
 */
export function handleSaveReplaySeed(state: GameState, seed: string, deps: OrchestratorDeps): void {
  state.replaySeed = seed.trim();
  state.seedDraft = state.replaySeed;
  state.seedModalOpen = false;
  deps.render();
  document.querySelector<HTMLButtonElement>("#seed-button")?.focus();
  deps.notify?.({ key: "save-seed", message: state.replaySeed ? "Replay seed set." : "Fresh matchups enabled.", duration: 4000 });
}

/**
 * Toggle sound enabled state
 * Persists to localStorage and focuses the sound button
 */
export function handleToggleSound(setSoundEnabled: (enabled: boolean) => void, deps: OrchestratorDeps): void {
  const enabled = !getSoundEnabled();
  setSoundEnabled(enabled);
  setSoundEnabledPersisted(enabled);
  deps.render();
  document.querySelector<HTMLButtonElement>("#sound-enabled")?.focus();
}

/**
 * Move keyboard cursor for navigation
 * Used for arrow key navigation in setup steps
 */
export function handleKeyboardMoveCursor(state: GameState, cursor: number, deps: OrchestratorDeps): void {
  state.setupCursor = cursor;
  deps.render();
  const selector = state.setupStep === "mode"
    ? "[data-intro-mode]"
    : state.setupStep === "division"
      ? "[data-division]"
      : "[data-length]";
  document.querySelectorAll<HTMLInputElement>(selector)[cursor]?.focus();
}
