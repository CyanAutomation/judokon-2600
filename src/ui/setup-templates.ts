/**
 * Setup Screen Templates
 *
 * HTML generation for game mode selection, division choice, weight class selection, and match length configuration.
 */

import { actionButton, actionGroup, primaryButton, quietButton, radioChoice, surface, terminalMenu, utilityButton } from "./controls";
import { type GameState } from "../state";
import { createHelpers, lengths, weights, type Helpers } from "./helpers";
import { getSoundEnabled } from "./helpers/soundStorage";
import { escapeHtml as esc } from "./utils/escapeHtml";
import { modalDialogComponent, setupFieldsetComponent } from "./components/markup";
import { editableSummary } from "./components/editable-summary";
import { getNoticeDuration } from "./noticePreferences";
import { status } from "./helpers/status";
import { pointRule, tieRule } from "./constants";
import { playerProgressComponent } from "./components/player-progression";

export function footerUtilities(state: GameState): string {
  const soundEnabled = getSoundEnabled();
  const duration = getNoticeDuration();
  const notificationSettings = `<label class="notice-duration" for="notice-duration">Notification duration<select id="notice-duration" class="touch-target">${[["normal", "Standard"], ["long", "Extended"], ["manual", "Until dismissed"]].map(([value, label]) => `<option value="${value}" ${duration === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>`;
  const seedLabel = state.replaySeed ? `Replay seed: ${state.replaySeed}` : "Replay seed: Random";
  const installOption = state.installPromptAvailable
    ? utilityButton("install-app", "Install app")
    : state.iosInstallHint ? `<p class="install-hint">Share, then Add to Home Screen</p>` : "";
  return `<details class="footer-settings"><summary>Game settings</summary><div class="footer-utilities" role="group" aria-label="Game settings">${utilityButton("seed-button", seedLabel)}${utilityButton("sound-enabled", `Sound: ${soundEnabled ? "On" : "Off"}`, soundEnabled)}${utilityButton("reset-player-progress", "Reset player progress")}${installOption}${notificationSettings}</div></details>`;
}

export function seedDialog(state: GameState): string {
  const dialog = state.seedModalOpen
    ? modalDialogComponent({
      id: "seed-dialog",
      labelledBy: "seed-dialog-title",
      className: "panel seed-dialog",
      content: `<p class="eyebrow">Replay setup</p><h1 id="seed-dialog-title">Set a replay seed</h1><p>Use the same seed to replay the same matchups, as long as the Budokon judoka catalogue has not changed.</p><form method="dialog" class="seed-dialog-form"><label for="replay-seed">Replay seed<input id="replay-seed" value="${esc(state.seedDraft ?? state.replaySeed)}" placeholder="Leave blank for a fresh matchup" autocomplete="off" spellcheck="false" autofocus /></label>${actionGroup(`${quietButton("cancel-seed", "Cancel", "Esc")}${primaryButton("save-seed", "Use seed", "Enter", false, { type: "submit", value: "save" })}`, { label: "Replay seed actions", className: "dialog-actions" })}</form>`
    })
    : "";
  return dialog;
}

/**
 * Generate advanced options section
 */
export function advanced(state: GameState): string {
  return `${footerUtilities(state)}${seedDialog(state)}`;
}

function modeChoices(state: GameState, cursor: number): string {
  const classic = radioChoice({
    id: "mode-classic", name: "game-mode", label: "Classic Battle", compactLabel: "Classic",
    description: "Fresh matchups", shortcut: "C", checked: state.mode === "classic", active: cursor === 0,
    data: { "data-intro-mode": "classic" }
  });
  const champion = radioChoice({
    id: "mode-champion", name: "game-mode", label: "Champion", description: "Build a streak",
    shortcut: "H", checked: state.mode === "champion", active: cursor === 1,
    data: { "data-intro-mode": "champion" }
  });
  return classic + champion;
}

function divisionChoices(state: GameState, cursor: number): string {
  const absolute = radioChoice({
    id: "division-absolute", name: "division", label: "Absolute", description: "Open weight",
    shortcut: "A", checked: state.division === "absolute", active: cursor === 0,
    data: { "data-division": "absolute" }
  });
  const weight = radioChoice({
    id: "division-weight", name: "division", label: "Weight class", compactLabel: "Weight",
    description: "Match with judoka near your weight", shortcut: "W", checked: state.division === "weight", active: cursor === 1,
    data: { "data-division": "weight" }
  });
  return absolute + weight;
}

function lengthChoices(state: GameState, cursor: number): string {
  return lengths.map((points, index) => radioChoice({
    id: `length-${points}`,
    name: "match-length",
    label: ["Quick", "Medium", "Long"][index]!,
    description: `First to ${points}`,
    shortcut: String(index + 1),
    checked: state.lengthIndex === index,
    active: cursor === index,
    disabled: state.busy,
    data: { "data-length": String(points) }
  })).join("");
}

function setupContext(helpers: Helpers, division?: string): string {
  return editableSummary("Selected match settings", [
    { label: "Game mode", value: helpers.modeLabel(), step: "mode" },
    ...(division === undefined ? [] : [{ label: "Division", value: division, step: "division" }])
  ]);
}

function setupAction(content: string): string {
  return `<span class="setup-action-home" hidden></span>${actionGroup(content, { label: "Setup actions", className: "setup-actions" })}`;
}

function setupProgress(state: GameState, step: NonNullable<GameState["setupStep"]>): string {
  const steps: string[] = state.division === "weight"
    ? ["mode", "division", "weight", "length"]
    : ["mode", "division", "length"];
  const index = Math.max(steps.indexOf(step), 0) + 1;
  const segments = steps.map((_, segmentIndex) => {
    const stateClass = segmentIndex === index - 1 ? " is-current" : segmentIndex < index - 1 ? " is-complete" : "";
    return `<span class="setup-progress-segment${stateClass}" aria-hidden="true"></span>`;
  }).join("");
  return `<div class="setup-progress"><span class="setup-progress-text">Step ${index} of ${steps.length}</span><div class="setup-progress-track" role="progressbar" aria-label="Match setup progress" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="${index}" aria-valuetext="Step ${index} of ${steps.length}">${segments}</div></div>`;
}

function setupPanel(state: GameState, helpers: Helpers): string {
  const step = state.setupStep ?? "mode";
  const cursor = state.setupCursor ?? 0;
  if (step === "mode") {
    const hint = state.mode === "champion"
      ? "Keep your judoka and face a rotating line-up of opponents."
      : "Meet a fresh opponent every round.";
    return `${setupProgress(state, step)}${setupFieldsetComponent("Choose game mode", `${terminalMenu(modeChoices(state, cursor), "Customise match")}<small>${hint}</small>`)}${setupAction(`${actionButton("quick-start", "Play now", "primary", false, undefined, { describedBy: "play-now-summary" })}${quietButton("continue-setup", "Customise match", "Enter")}`)}`;
  }
  if (step === "division") {
    return `${setupContext(helpers)}${setupProgress(state, step)}${setupFieldsetComponent("Choose division", terminalMenu(divisionChoices(state, cursor)))}${setupAction(primaryButton("continue-setup", "Continue", "Enter"))}`;
  }
  if (step === "weight") {
    const options = [
      `<option value="random" ${state.weight === "random" ? "selected" : ""}>Random weight class</option>`,
      ...weights.map((weight) => `<option value="${weight}" ${state.weight === weight ? "selected" : ""}>${weight} kg</option>`)
    ].join("");
    return `${setupContext(helpers, "Weight class")}${setupProgress(state, step)}${setupFieldsetComponent("Choose weight class", `<label class="weight-picker" for="weight-class"><span>Match by weight class</span><select id="weight-class">${options}</select></label>`)}${setupAction(primaryButton("confirm-weight", "Continue", "Enter"))}`;
  }

  return `${setupContext(helpers, helpers.divisionLabel())}${setupProgress(state, step)}${setupFieldsetComponent("Choose match length", terminalMenu(lengthChoices(state, cursor), "Start match"))}<p class="setup-rule"><strong>${pointRule}</strong> ${tieRule}</p><p class="start-context">First to ${state.target} points</p>${setupAction(primaryButton("start", "Start match", "Enter", state.busy))}`;
}

/**
 * Generate intro screen HTML
 */
export function intro(state: GameState): string {
  const helpers = createHelpers(state);
  const step = state.setupStep ?? "mode";
  const statusMessage = status(state);
  const firstStep = step === "mode";
  const description = firstStep
    ? `<p id="play-now-summary" class="intro-lede">${esc(helpers.modeLabel())} · ${esc(state.division === "absolute" ? "Open weight" : helpers.divisionLabel())} · First to ${state.target}</p><p class="intro-footnote">Your last setup will be waiting here next time.</p>`
    : "";
  const feedback = state.busy || state.errorMessage ? " intro-status--feedback" : "";
  return `<section class="intro" data-setup-step="${step}" aria-labelledby="intro-title"><div class="intro-copy">${firstStep ? '<p class="eyebrow">Choose your challenge</p>' : ""}<h1 id="intro-title">${firstStep ? "Step into the judoka circuit." : "Customise match"}</h1>${description}<p class="intro-status${feedback}">${esc(statusMessage)}<span class="block-cursor" aria-hidden="true">█</span></p></div>${surface("section", "intro-mode-panel", "Match setup", `${helpers.eyebrow("Match setup")}${setupPanel(state, helpers)}${playerProgressComponent(state.playerProfile, state.progressionStatus)}`)}</section>`;
}
