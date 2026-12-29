/**
 * Click Event Handlers
 * 
 * Handles click events on buttons throughout the application.
 * Routes button clicks to appropriate handlers (start, next, stat selection, etc.).
 */

import type { GameState, SetupStep } from "../state";
import type { Match } from "../game/game";
import type { StatKey } from "../api/types";

type ButtonHandler = (button: HTMLButtonElement, state: GameState, handlers: ButtonHandlers) => void;

interface ButtonHandlers {
  start: (seed?: string) => void;
  copyReplaySeed: () => Promise<void>;
  next: (m: Match) => Promise<void>;
  resolve: (s: StatKey) => void;
  clearAndExit: () => void;
  requestQuit?: () => void;
  setSetupStep?: (step: SetupStep) => void;
  openSeedModal?: () => void;
  toggleSound?: () => void;
  installApp?: () => void;
  openResetProgression?: () => void;
  cancelResetProgression?: () => void;
  confirmResetProgression?: () => void;
}

/**
 * Map-based button handler dispatch
 */
const buttonHandlers = new Map<string, ButtonHandler>([
  ["seed-button", (_, __, h) => h.openSeedModal?.()],
  ["cancel-seed", b => b.closest<HTMLDialogElement>("dialog")?.close("cancel")],
  ["save-seed", (b, state) => {
    const dialog = b.closest<HTMLDialogElement>("dialog");
    if (!dialog) return;
    state.seedDraft = dialog.querySelector<HTMLInputElement>("#replay-seed")?.value ?? state.seedDraft;
  }],
  ["sound-enabled", (_, __, h) => h.toggleSound?.()],
  ["install-app", (_, __, h) => h.installApp?.()],
  ["reset-player-progress", (_, __, h) => h.openResetProgression?.()],
  ["cancel-reset-progress", (_, __, h) => h.cancelResetProgression?.()],
  ["confirm-reset-progress", (_, __, h) => h.confirmResetProgression?.()],
  ["continue-setup", (_, state, h) => {
    if (state.busy || state.match) return;
    const step = state.setupStep ?? "mode";
    const nextStep = step === "mode"
      ? "division"
      : step === "division"
        ? state.division === "weight" ? "weight" : "length"
        : null;
    if (nextStep) h.setSetupStep?.(nextStep);
  }],
  ["confirm-weight", (_, state, h) => {
    if (!state.busy && !state.match) h.setSetupStep?.("length");
  }],
  ["start", (_, __, h) => h.start()],
  ["quick-start", (_, __, h) => h.start()],
  ["retry", (_, __, h) => h.start()],
  ["replay", (_, state, h) => h.start(state.activeSeed)],
  ["copy-seed", (_, __, h) => void h.copyReplaySeed()],
  ["next", (_, s, h) => s.match && void h.next(s.match)],
  ["quit", (_, __, h) => h.requestQuit ? h.requestQuit() : h.clearAndExit()]
]);

export function handleClickEvent(
  e: MouseEvent,
  state: GameState,
  handlers: ButtonHandlers
): void {
  dispatchButtonAction(e.target as Element, state, handlers);
}

function dispatchButtonAction(target: Element, state: GameState, handlers: ButtonHandlers): void {
  const button = target.closest<HTMLButtonElement>("button");
  if (!button || button.disabled) return;

  // Check for direct ID match
  const buttonHandler = buttonHandlers.get(button.id);
  if (buttonHandler) {
    buttonHandler(button, state, handlers);
    return;
  }

  // Check for setup step button
  if (button.dataset.setupStep) {
    handlers.setSetupStep?.(button.dataset.setupStep as SetupStep);
    return;
  }

  // Check for stat selection button
  if (button.dataset.stat) {
    handlers.resolve(button.dataset.stat as StatKey);
  }
}
