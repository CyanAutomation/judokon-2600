import { layoutMatchActions, layoutSetupActions } from "./layout";
import type { GameState } from "../state";
import { shortcutHint } from "./controls";
import { footerUtilities, intro, seedDialog } from "./setup-templates";
import { game } from "./game-templates";
import { createHelpers, headerContext, status } from "./helpers";
import { escapeHtml as esc } from "./utils/escapeHtml";
import { mountDojoNotesA2uiIn } from "./a2ui/dojoNotes";
import { tacticalNotes } from "./tacticalMessages";
import { keyboardShortcutScope } from "./components/keyboard-shortcut-scope";
import { progressionResetDialogComponent } from "./components/player-progression";

/**
 * Generate keyboard shortcut hint based on current game state
 */
function generateHint(state: GameState): string {
  if (!state.match) {
    // Setup phase hints
    if (state.setupStep === "mode" || !state.setupStep) {
      return `${shortcutHint("C / H")} Choose a game mode`;
    }
    if (state.setupStep === "division") {
      return `${shortcutHint("A / W")} Choose a division`;
    }
    if (state.setupStep === "weight") {
      return `${shortcutHint("Enter")} Continue`;
    }
    return `${shortcutHint("1–3")} Choose a length ${shortcutHint("Enter")} Start`;
  }

  // Match phase hints
  if (state.pendingStat) {
    return "Opponent is sizing you up…";
  }
  if (state.match.phase === "selecting") {
    return `${shortcutHint("1–5")} Pick a stat ${shortcutHint("Esc / Q")} Quit match`;
  }
  if (state.match.phase === "awaitingNext") {
    return `${shortcutHint("Enter")} Next round ${shortcutHint("Esc / Q")} Quit match`;
  }
  return `${shortcutHint("Enter")} Replay match ${shortcutHint("Esc / Q")} Change settings`;
}

/**
 * Generate optional footer settings panel
 */
function generateSettings(state: GameState): string {
  return state.match ? "" : footerUtilities(state);
}

function renderDialogs(state: GameState): string {
  if (state.match) return "";
  return `${seedDialog(state)}${progressionResetDialogComponent(Boolean(state.resetProgressionOpen))}`;
}

function mountSeedDialog(root: HTMLElement, state: GameState, onClose?: (returnValue: string) => void): void {
  if (!state.seedModalOpen) return;
  const dialog = root.querySelector<HTMLDialogElement>("#seed-dialog");
  if (!dialog) return;
  dialog.addEventListener("close", () => {
    if (root.querySelector("#seed-dialog") !== dialog) return;
    const returnValue = dialog.returnValue;
    dialog.returnValue = "";
    onClose?.(returnValue);
  }, { once: true });
  dialog.showModal();
}

function mountProgressionResetDialog(root: HTMLElement, state: GameState, onClose?: () => void): void {
  if (!state.resetProgressionOpen) return;
  const dialog = root.querySelector<HTMLDialogElement>("#reset-progression-dialog");
  if (!dialog) return;
  dialog.addEventListener("close", () => {
    if (root.querySelector("#reset-progression-dialog") !== dialog) return;
    onClose?.();
  }, { once: true });
  dialog.showModal();
}

export function renderApp(
  root: HTMLElement,
  state: GameState,
  onSeedDialogClose?: (returnValue: string) => void,
  onProgressionDialogClose?: () => void
): void {
  const settingsOpen = root.querySelector<HTMLDetailsElement>(".footer-settings")?.open;
  const matchDetailsOpen = root.querySelector<HTMLDetailsElement>(".match-details")?.open;
  const helpers = createHelpers(state);
  const hint = generateHint(state);
  const mainClass = !state.match ? "intro-main" : "";
  const quietMatchStatus = Boolean(state.match && !state.busy && !state.errorMessage && (state.match.phase === "selecting" || state.result));
  const content = !state.match
    ? intro(state)
    : `<h1 id="game-title" class="visually-hidden">Round ${state.match.matchNumber} match</h1><p id="status" class="${quietMatchStatus ? "visually-hidden" : "active-command"}">${esc(status(state))} <span class="block-cursor" aria-hidden="true">█</span></p>${game(state.match, state, helpers)}`;

  const settings = generateSettings(state);
  const dialog = renderDialogs(state);
  const footer = state.match
    ? `<footer class="match-footer"><div class="footer-toolbar"><span class="footer-hint">${hint}</span></div></footer>`
    : `<footer><div class="footer-toolbar"><span class="footer-hint">${hint}</span>${settings}</div></footer>`;
  const activeMainClass = state.match
    ? `match-main${state.match.phase === "matchOver" ? " match-main--complete" : ""}`
    : mainClass;
  root.innerHTML = `<div class="app-scroll"><header><div class="brand">JU-DO-KON! <span aria-hidden="true">·</span> CIRCUIT 2600</div><p>${headerContext(state, helpers)}</p></header><main id="game" tabindex="-1" class="${activeMainClass}" ${keyboardShortcutScope("gameplay")}>${content}</main>${footer}${dialog}</div>`;
  mountSeedDialog(root, state, onSeedDialogClose);
  mountProgressionResetDialog(root, state, onProgressionDialogClose);
  if (state.match) mountDojoNotesA2uiIn(root, tacticalNotes(state.match, state));
  const matchDetails = root.querySelector<HTMLDetailsElement>(".match-details");
  if (matchDetails) {
    matchDetails.open = matchDetailsOpen ?? window.matchMedia?.("(min-width: 701px)").matches ?? false;
  }
  if (settingsOpen) {
    const settings = root.querySelector<HTMLDetailsElement>(".footer-settings");
    if (settings) settings.open = true;
  }
  layoutSetupActions(root);
  layoutMatchActions(root);
}
