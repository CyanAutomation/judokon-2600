import "../../style.css";
import "./pocket-arena.css";
import { nextMatch, selectStat } from "../../game/game";
import type { GameMode, MatchResult } from "../../game/game";
import type { StatKey } from "../../api/types";
import { createPocketPreviewState, isPreviewScenario, pocketOpponent, pocketPlayer, type PocketPreviewState, type PreviewScenario } from "./fixtures";
import { renderPocketPreview } from "./templates";

if (!import.meta.env.DEV) throw new Error("Pocket Arena preview is only available in the development server");

const stageElement = document.querySelector<HTMLDivElement>("#preview-stage");
const appElement = document.querySelector<HTMLDivElement>("#pocket-app");
if (!stageElement || !appElement) throw new Error("Pocket Arena preview shell is missing");
const stage = stageElement;
const app = appElement;

type DevicePreset = "auto" | "phone" | "tablet" | "desktop";
type Orientation = "portrait" | "landscape";
type StrongestCue = "star" | "border";
let scenario: PreviewScenario = "quick-start";
let model = createPocketPreviewState(scenario);
let device: DevicePreset = "auto";
let orientation: Orientation = "portrait";
let manualOrientation = false;
const requestedCue = new URL(window.location.href).searchParams.get("cue");
let strongestCue: StrongestCue = requestedCue === "border" ? "border" : "star";
stage.dataset.strongestCue = strongestCue;
const strongestCueControl = document.querySelector<HTMLSelectElement>("#preview-best-cue");
if (strongestCueControl) strongestCueControl.value = strongestCue;

const requestedScenario = new URL(window.location.href).searchParams.get("state");
if (isPreviewScenario(requestedScenario)) {
  scenario = requestedScenario;
  model = createPocketPreviewState(scenario);
}
const captureMode = new URL(window.location.href).searchParams.get("capture") === "1";
if (captureMode) document.body.classList.add("pocket-capture");

function settingsCopy(state: PocketPreviewState): string {
  const division = state.division === "absolute" ? "Absolute" : `${state.weightClass} kg`;
  return `${state.mode === "classic" ? "Classic Battle" : "Champion Run"} · First to ${state.target} · ${division}`;
}

function refreshSettingsSummary(): void {
  const summary = app.querySelector<HTMLElement>(".settings-current");
  if (summary) summary.textContent = settingsCopy(model);
}

function detailsMenuIsOpen(): boolean {
  return app.querySelector<HTMLDetailsElement>(".details-menu")?.open ?? false;
}

function restoreOpenDetails(detailsOpen: boolean): void {
  if (detailsOpen) app.querySelector<HTMLDetailsElement>(".details-menu")!.open = true;
}

function focusAfterRender(focusId?: string): void {
  if (focusId) app.querySelector<HTMLElement>(`#${CSS.escape(focusId)}`)?.focus({ preventScroll: true });
}

function render(focusId?: string): void {
  const detailsOpen = detailsMenuIsOpen();
  app.innerHTML = renderPocketPreview(model, strongestCue);
  restoreOpenDetails(detailsOpen);
  refreshSettingsSummary();
  focusAfterRender(focusId);
}

function buildFreshMatch(mode: GameMode, target: 3 | 5 | 10): void {
  const next = createPocketPreviewState("battle");
  next.mode = mode;
  next.target = target;
  next.match = {
    ...next.match,
    player: pocketPlayer,
    opponent: pocketOpponent,
    target,
    scores: { player: 0, opponent: 0 },
    mode,
    phase: "selecting",
    winner: null
  };
  next.history = [];
  next.screen = "battle";
  next.scenario = "battle";
  model = next;
  scenario = "battle";
  render();
  app.querySelector<HTMLButtonElement>(`[data-stat="power"]`)?.focus({ preventScroll: true });
}

function appendHistory(result: MatchResult): void {
  model.history = [...model.history, {
    roundNumber: result.match.matchNumber,
    stat: result.stat,
    outcome: result.outcome,
    playerValue: result.playerValue,
    opponentValue: result.opponentValue,
    opponentName: `${result.match.opponent.firstname} ${result.match.opponent.surname}`
  }];
}

function commitStat(stat: StatKey): void {
  if (model.screen !== "battle" || model.pending || model.match.phase !== "selecting") return;
  const operationState = model;
  model.pending = true;
  model.pendingStat = stat;
  render();
  window.setTimeout(() => {
    if (model !== operationState) return;
    const result = selectStat(model.match, stat);
    model.match = result.match;
    model.result = result;
    model.pending = false;
    model.pendingStat = null;
    appendHistory(result);
    model.screen = result.match.phase === "matchOver" ? "complete" : "result";
    render(result.match.phase === "matchOver" ? "preview-replay" : "preview-next");
  }, 450);
}

function advanceRound(): void {
  if (model.match.phase !== "awaitingNext") return;
  model.match = nextMatch(model.match, pocketPlayer, pocketOpponent);
  model.result = null;
  model.pending = false;
  model.pendingStat = null;
  model.screen = "battle";
  render("preview-next");
}

function resetToQuickStart(): void {
  scenario = "quick-start";
  model = createPocketPreviewState(scenario);
  render("preview-play-now");
}

function toggleSound(): void {
  model.soundEnabled = !model.soundEnabled;
  render("preview-sound");
}

const actionHandlers: Record<string, () => void> = {
  "preview-play-now": () => buildFreshMatch(model.mode, model.target),
  "preview-retry": () => buildFreshMatch(model.mode, model.target),
  "preview-next": advanceRound,
  "preview-replay": () => buildFreshMatch(model.mode, model.target),
  "preview-sound": toggleSound,
  "preview-quit": resetToQuickStart
};

function handleAction(button: HTMLButtonElement): void {
  const stat = button.dataset.stat;
  if (stat) {
    commitStat(stat as StatKey);
    return;
  }
  actionHandlers[button.id]?.();
}

app.addEventListener("click", event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
  if (button) handleAction(button);
});

function updateSelectedMode(input: HTMLInputElement): void {
  model.mode = input.value as GameMode;
  app.querySelectorAll<HTMLLabelElement>(".mode-options .choice-card").forEach(card => {
    const radio = card.querySelector<HTMLInputElement>("input[type=radio]");
    card.classList.toggle("is-selected", Boolean(radio?.checked));
  });
}

function updateTarget(input: HTMLInputElement): void {
  const value = Number(input.value);
  if (value === 3 || value === 5 || value === 10) model.target = value;
}

const inputSettings: Record<string, (input: HTMLInputElement) => void> = {
  "preview-mode": updateSelectedMode,
  "preview-target": updateTarget
};

function updateDivision(select: HTMLSelectElement): void {
  model.division = select.value === "weight" ? "weight" : "absolute";
}

const selectSettings: Record<string, (select: HTMLSelectElement) => void> = {
  "preview-division": updateDivision
};

function updateInputSetting(input: HTMLInputElement): void {
  inputSettings[input.name]?.(input);
}

function updateSelectSetting(select: HTMLSelectElement): void {
  selectSettings[select.id]?.(select);
}

function handleSettingsChange(event: Event): void {
  const target = event.target;
  if (target instanceof HTMLInputElement) updateInputSetting(target);
  else if (target instanceof HTMLSelectElement) updateSelectSetting(target);
  else return;
  refreshSettingsSummary();
}

app.addEventListener("change", handleSettingsChange);

function closeDetailsOnEscape(event: KeyboardEvent): boolean {
  if (event.key !== "Escape") return false;
  const details = app.querySelector<HTMLDetailsElement>(".details-menu[open]");
  if (!details) return false;
  details.open = false;
  details.querySelector("summary")?.focus({ preventScroll: true });
  return true;
}

function keyboardTargetIsEditing(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches("input, select, textarea") || Boolean(target.closest("details[open]")));
}

const statShortcuts: Record<string, StatKey> = { "1": "power", "2": "speed", "3": "technique", "4": "kumikata", "5": "newaza" };

function hasKeyboardModifier(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey;
}

function shortcutStat(event: KeyboardEvent): StatKey | null {
  if (hasKeyboardModifier(event) || model.screen !== "battle") return null;
  return statShortcuts[event.key] ?? null;
}

function handleKeydown(event: KeyboardEvent): void {
  if (closeDetailsOnEscape(event) || keyboardTargetIsEditing(event.target)) return;
  const stat = shortcutStat(event);
  if (!stat) return;
  event.preventDefault();
  commitStat(stat);
}

document.addEventListener("keydown", handleKeydown);

function updateDeviceButtons(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-device]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.device === device));
  });
}

const sizes: Record<Exclude<DevicePreset, "auto">, Record<Orientation, [number, number]>> = {
  phone: { portrait: [390, 844], landscape: [844, 390] },
  tablet: { portrait: [768, 1024], landscape: [1024, 768] },
  desktop: { portrait: [1280, 900], landscape: [900, 1280] }
};

function applyDeviceSize(): void {
  if (device === "auto" && !manualOrientation) {
    stage.style.inlineSize = "";
    stage.style.blockSize = "";
    return;
  }
  const preset = device === "auto" ? "phone" : device;
  const [width, height] = sizes[preset][orientation];
  stage.style.inlineSize = `${width}px`;
  stage.style.blockSize = `${height}px`;
}

function updateOrientationButton(): void {
  const button = document.querySelector<HTMLButtonElement>("#preview-orientation");
  if (!button) return;
  button.textContent = orientation === "portrait" ? "Portrait" : "Landscape";
  button.setAttribute("aria-label", `Switch preview to ${orientation === "portrait" ? "landscape" : "portrait"}`);
  button.setAttribute("aria-pressed", String(orientation === "landscape"));
}

function applyDevice(nextDevice = device): void {
  device = nextDevice;
  stage.dataset.device = device;
  stage.dataset.orientation = orientation;
  updateDeviceButtons();
  applyDeviceSize();
  updateOrientationButton();
}

document.querySelectorAll<HTMLButtonElement>("button[data-device]").forEach(button => {
  button.addEventListener("click", () => {
    manualOrientation = false;
    orientation = "portrait";
    applyDevice((button.dataset.device as DevicePreset | undefined) ?? "auto");
  });
});

document.querySelector<HTMLButtonElement>("#preview-orientation")?.addEventListener("click", () => {
  orientation = orientation === "portrait" ? "landscape" : "portrait";
  manualOrientation = true;
  applyDevice();
});

document.querySelector<HTMLSelectElement>("#preview-state")?.addEventListener("change", event => {
  const value = (event.currentTarget as HTMLSelectElement).value;
  if (!isPreviewScenario(value)) return;
  scenario = value;
  model = createPocketPreviewState(scenario);
  render();
});

strongestCueControl?.addEventListener("change", event => {
  const value = (event.currentTarget as HTMLSelectElement).value;
  if (value !== "star" && value !== "border") return;
  strongestCue = value;
  stage.dataset.strongestCue = strongestCue;
  render();
});

document.querySelector<HTMLInputElement>("#preview-compact")?.addEventListener("change", event => {
  const compact = (event.currentTarget as HTMLInputElement).checked;
  stage.dataset.density = compact ? "compact" : "comfortable";
  stage.dataset.compactPreference = String(compact);
});

document.querySelector<HTMLSelectElement>("#preview-text-size")?.addEventListener("change", event => {
  const value = (event.currentTarget as HTMLSelectElement).value;
  document.documentElement.style.fontSize = value === "large" ? "200%" : "";
});

function applyDensity(width: number, height: number): void {
  stage.dataset.density = width <= 380 || height <= 620 ? "compact" : "comfortable";
}

function observeDensity(entries: ResizeObserverEntry[]): void {
  if (document.querySelector<HTMLInputElement>("#preview-compact")?.checked) return;
  const entry = entries[0];
  if (entry) applyDensity(entry.contentRect.width, entry.contentRect.height);
}

const densityObserver = new ResizeObserver(observeDensity);
densityObserver.observe(stage);

render();
applyDevice();
