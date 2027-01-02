import { STAT_KEYS, type Judoka } from "../../api/types";
import { rankedStats, strongestStats, type MatchResult } from "../../game/game";
import { labels, type Helpers } from "../../ui/helpers";
import { buttonChoice, badge, definitionList, primaryButton, quietButton, radioChoice, surface, utilityButton } from "../../ui/controls";
import { fighterCard } from "../../ui/fighterCard";
import { escapeHtml as esc } from "../../ui/utils/escapeHtml";
import { matchResultLabel, outcomeLabel, type PocketPreviewState, type PreviewHistoryItem } from "./fixtures";

const previewHelpers: Helpers = {
  nameOf: judoka => `${judoka.firstname} ${judoka.surname}`,
  detailOf: judoka => `${judoka.country} · ${judoka.weightClass} kg`,
  divisionLabel: () => "Absolute",
  modeLabel: () => "Classic Battle",
  eyebrow: label => `<p class="eyebrow">${esc(label)}</p>`
};

function settingSummary(state: PocketPreviewState): string {
  const division = state.division === "absolute" ? "Absolute" : `${state.weightClass} kg`;
  return `${state.mode === "classic" ? "Classic Battle" : "Champion Run"} · First to ${state.target} · ${division}`;
}

function screenHeader(title: string, context: string): string {
  return `<div class="screen-heading"><p class="eyebrow">${esc(context)}</p><h1 id="screen-title">${esc(title)}</h1></div>`;
}

function xpPreview(): string {
  return surface("section", "xp-preview", "Player XP preview", `<div class="xp-preview-heading"><span class="eyebrow">PLAYER XP</span><strong>Level 4 · 1,280 XP</strong></div><progress aria-label="Sample progress to level 5" max="500" value="280">56%</progress><p><span>220 XP to level 5</span><span>Sample progress</span></p>`);
}

function settings(state: PocketPreviewState): string {
  return `<details class="settings-edit"><summary><span class="eyebrow">CURRENT SETTINGS</span><strong class="settings-current">${esc(settingSummary(state))}</strong><span class="settings-edit-word">Edit</span></summary><div class="settings-fields"><fieldset class="target-options"><legend>First to</legend>${([3, 5, 10] as const).map(target => `<label><input type="radio" name="preview-target" value="${target}"${state.target === target ? " checked" : ""} /><span>${target}</span></label>`).join("")}</fieldset><label class="division-select-label" for="preview-division">Division<select id="preview-division"><option value="absolute"${state.division === "absolute" ? " selected" : ""}>Absolute</option><option value="weight"${state.division === "weight" ? " selected" : ""}>Weight class · ${esc(state.weightClass)} kg</option></select></label></div></details>`;
}

function quickStart(state: PocketPreviewState): string {
  const error = state.errorMessage
    ? `<aside class="preview-error" role="alert"><strong>Sample draw failed.</strong><span>${esc(state.errorMessage)}</span>${quietButton("preview-retry", "Retry sample", "↵")}</aside>`
    : "";
  const loading = state.loading
    ? `<p class="preview-loading" role="status" aria-live="polite"><span class="block-cursor" aria-hidden="true">█</span>Preparing the synthetic matchup…</p>`
    : "";
  const modeCards = `<fieldset class="mode-options" role="radiogroup" aria-label="Choose battle mode"><legend>Choose mode</legend>${radioChoice({ id: "preview-mode-classic", name: "preview-mode", label: "Classic Battle", description: `Rotate both judoka · first to ${state.target}`, shortcut: "C", checked: state.mode === "classic", data: { "data-mode": "classic" } })}${radioChoice({ id: "preview-mode-champion", name: "preview-mode", label: "Champion Run", description: "Keep your judoka · meet the next rival", shortcut: "H", checked: state.mode === "champion", data: { "data-mode": "champion" } })}</fieldset>`;
  return `<section class="pocket-screen quick-start-screen" data-screen="quick-start" aria-labelledby="screen-title">${screenHeader("Quick Start", "POCKET ARENA")}<div class="quick-start-content">${error}${loading}${modeCards}${settings(state)}${xpPreview()}</div><div class="pocket-actions">${primaryButton("preview-play-now", "Play now", "↵", state.loading)}<p>Pick one stat each round. Higher rating wins; ties draw.</p></div>${detailsMenu(state)}</section>`;
}

function scoreboard(state: PocketPreviewState): string {
  const { match } = state;
  return surface("section", "pocket-scoreboard", "Match scoreboard", `<div class="scoreboard-context"><span>ROUND ${match.matchNumber}</span><span>FIRST TO ${match.target}</span></div><div class="pocket-score"><div><span>You</span><strong>${match.scores.player}</strong></div><span class="score-divider" aria-hidden="true">:</span><div><span>Opponent</span><strong>${match.scores.opponent}</strong></div></div>`);
}

function identity(judoka: Judoka, side: "player" | "opponent"): string {
  const label = side === "player" ? "You" : "Opponent";
  const rarity = judoka.rarity || "Unclassified";
  return `<article class="fighter-identity ${side}" aria-label="${label} fighter"><span class="fighter-side">${label}</span><strong class="fighter-name">${esc(`${judoka.firstname} ${judoka.surname}`)}</strong>${badge(rarity, `rarity rarity-${rarity.toLowerCase()}`)}</article>`;
}

function fighterIdentities(state: PocketPreviewState): string {
  return `<div class="fighter-identities" role="group" aria-label="Fighter identities">${identity(state.match.player, "player")}<span class="versus" aria-hidden="true">VS</span>${identity(state.match.opponent, "opponent")}</div>`;
}

function intel(state: PocketPreviewState): string {
  const topStats = rankedStats(state.match.opponent).slice(0, 2).map(stat => labels[stat]).join(" · ");
  return `<p class="opponent-intel"><span class="eyebrow">Opponent top two</span><strong>${esc(topStats)}</strong></p>`;
}

function statChoices(state: PocketPreviewState, strongestCue: "star" | "border"): string {
  const strongest = strongestStats(state.match.player);
  const choices = STAT_KEYS.map((stat, index) => buttonChoice({
    label: labels[stat],
    shortcut: String(index + 1),
    value: String(state.match.player.stats[stat]),
    data: `data-stat="${stat}"`,
    disabled: state.pending,
    selected: state.pendingStat === stat,
    strongest: strongest.includes(stat),
    strongestCue
  })).join("");
  return `<section class="stats pocket-stats" role="group" aria-label="Stat choices">${choices}</section>`;
}

function waitingStatus(state: PocketPreviewState): string {
  if (!state.pending || !state.pendingStat) return "";
  return `<p class="pending-status" role="status" aria-live="polite"><span class="block-cursor" aria-hidden="true">█</span>Opponent is sizing you up · ${esc(labels[state.pendingStat])}</p>`;
}

function notification(state: PocketPreviewState): string {
  return state.notice ? `<aside class="pocket-notice" role="status" aria-live="polite" aria-label="Sample notification"><span class="eyebrow">NOTICE</span><span>${esc(state.notice)}</span></aside>` : "";
}

function historyList(items: readonly PreviewHistoryItem[]): string {
  if (!items.length) return "<p>No resolved sample rounds yet.</p>";
  return `<ol class="preview-history">${items.map(item => `<li><span>R${item.roundNumber} · ${esc(labels[item.stat])}</span><strong>${esc(item.opponentName)}</strong><span>${item.playerValue} : ${item.opponentValue}</span><span class="history-outcome">${item.outcome === "player" ? "WIN" : item.outcome === "opponent" ? "LOSS" : "DRAW"}</span></li>`).join("")}</ol>`;
}

function fighterDetails(state: PocketPreviewState): string {
  const selectedStat = state.result?.stat ?? null;
  const revealOpponent = Boolean(state.result);
  const fighters = [
    fighterCard({ judoka: state.match.player, side: "player", helpers: previewHelpers, result: state.result, selectedStat, revealStats: true }),
    fighterCard({ judoka: state.match.opponent, side: "opponent", helpers: previewHelpers, result: state.result, selectedStat, revealStats: revealOpponent })
  ].join("");
  return `<section aria-label="Fighter details"><h2>Fighter details</h2><div class="fighter-pair pocket-fighter-details">${fighters}</div></section>`;
}

function utilityOptions(state: PocketPreviewState): string {
  const quit = state.screen === "quick-start" ? "" : quietButton("preview-quit", "Quit to Quick Start", "Esc");
  return `<div class="preview-options-row">${utilityButton("preview-sound", `Sound: ${state.soundEnabled ? "On" : "Off"}`, state.soundEnabled)}${quit}</div>`;
}

function detailsMenu(state: PocketPreviewState): string {
  const history = `<details class="detail-disclosure"><summary>Round history · ${state.history.length}</summary>${historyList(state.history)}</details>`;
  const glossary = `<details class="detail-disclosure"><summary>Stat glossary</summary>${definitionList([{ label: "Kumi-kata", value: "Grip fighting" }, { label: "Ne-waza", value: "Ground work" }], "pocket-glossary")}</details>`;
  return `<details class="details-menu"><summary class="touch-target">Details &amp; options</summary><div class="details-panel">${fighterDetails(state)}${history}${glossary}${utilityOptions(state)}<p class="sample-only-note">Display-only sample · controls stay inside this preview.</p></div></details>`;
}

function battle(state: PocketPreviewState, strongestCue: "star" | "border"): string {
  const description = `<p class="decision-copy">Higher rating wins the point; a tie is a draw.</p>`;
  const noticeClass = state.notice ? " has-notice" : "";
  return `<section class="pocket-screen battle-screen${noticeClass}" data-screen="battle" aria-labelledby="screen-title">${screenHeader("Choose a stat", state.mode === "classic" ? "CLASSIC BATTLE" : "CHAMPION RUN")}${notification(state)}${scoreboard(state)}${fighterIdentities(state)}<section class="decision-section" aria-label="Round decision">${intel(state)}${description}${waitingStatus(state)}${statChoices(state, strongestCue)}</section>${detailsMenu(state)}</section>`;
}

function resultPanel(result: MatchResult, complete: boolean): string {
  const label = complete ? matchResultLabel(result.outcome) : outcomeLabel(result.outcome);
  const playerName = `${result.match.player.firstname} ${result.match.player.surname}`;
  const opponentName = `${result.match.opponent.firstname} ${result.match.opponent.surname}`;
  return `<section class="comparison-panel outcome-${result.outcome}" role="region" aria-label="Stat comparison" aria-live="polite"><h2>${esc(label)}</h2><p class="comparison-stat">${esc(labels[result.stat])}</p><div class="comparison-values"><div><span>You · ${esc(playerName)}</span><strong>${result.playerValue}</strong></div><span class="comparison-divider" aria-hidden="true">VS</span><div><span>Opponent · ${esc(opponentName)}</span><strong>${result.opponentValue}</strong></div></div><p class="comparison-callout">${result.outcome === "player" ? "You take the point." : result.outcome === "opponent" ? "Opponent takes the point." : "Ratings are tied."}</p></section>`;
}

function resultAction(complete: boolean): string {
  const id = complete ? "preview-replay" : "preview-next";
  const label = complete ? "Replay match" : "Next round";
  return primaryButton(id, label, "↵");
}

function xpTakeaway(complete: boolean): string {
  if (!complete) return "";
  return surface("section", "xp-takeaway", "XP takeaway", `<span class="eyebrow">XP TAKEAWAY · SAMPLE</span><strong>+180 XP</strong><span>1,280 → 1,460 XP</span><small>Display-only sample · no progression is changed</small>`);
}

function resolvedHeader(complete: boolean): string {
  const heading = complete ? "Match complete" : "Round result";
  const eyebrow = complete ? "MATCH OVER" : "ROUND RESOLVED";
  return screenHeader(heading, eyebrow);
}

function resultScreen(state: PocketPreviewState, complete: boolean, strongestCue: "star" | "border"): string {
  const result = state.result;
  if (!result) return battle(state, strongestCue);
  const screenName = complete ? "complete" : "result";
  return `<section class="pocket-screen resolved-screen" data-screen="${screenName}" aria-labelledby="screen-title">${resolvedHeader(complete)}${scoreboard(state)}${fighterIdentities(state)}${resultPanel(result, complete)}${xpTakeaway(complete)}<div class="pocket-actions">${resultAction(complete)}</div>${detailsMenu(state)}</section>`;
}

export function renderPocketPreview(state: PocketPreviewState, strongestCue: "star" | "border" = "star"): string {
  if (state.screen === "quick-start") return quickStart(state);
  if (state.screen === "battle") return battle(state, strongestCue);
  return resultScreen(state, state.screen === "complete", strongestCue);
}
