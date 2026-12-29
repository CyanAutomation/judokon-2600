/**
 * Game Screen Templates
 * 
 * HTML generation for the active match interface, including fighter cards, scoreboards, results, and round history.
 */

import { STAT_KEYS, type StatKey } from "../api/types";
import { actionRow, buttonChoice, type ButtonChoiceConfig, disclosure, primaryButton, quietButton, surface, utilityButton } from "./controls";
import { type Match, type MatchResult, rankedStats, strongestStats } from "../game/game";
import { type GameState } from "../state";
import { labels, type Helpers } from "./helpers";
import { matchOutcomeCopy, pointRule, roundOutcomeCopy } from "./constants";
import { escapeHtml as esc } from "./utils/escapeHtml";
import { championProgress, matchBreakdownContent, matchTakeaway } from "./match-templates";
import { fighterCard } from "./fighterCard";
import { getSoundEnabled } from "./helpers/soundStorage";
import { matchRewardTakeawayComponent } from "./components/player-progression";

/**
 * Generate score pips
 */
function pips(score: number, side: "player" | "opponent", match: Match, result: MatchResult | null): string {
  return Array.from({ length: match.target }, (_, i) => `<span class="score-pip ${side} ${i < score ? "earned" : ""} ${i === score - 1 && result?.outcome === side ? "just-earned" : ""}" aria-hidden="true"></span>`).join("");
}

/**
 * Generate scoreboard HTML
 */
function scoreboard(m: Match, result: MatchResult | null): string {
  return surface("section", "scoreboard", `Match score: You ${m.scores.player}, opponent ${m.scores.opponent}. First to ${m.target} points.`, `<div class="score-side player"><span>You</span><strong>${m.scores.player}</strong><div class="score-pips">${pips(m.scores.player, "player", m, result)}</div></div><p>First to ${m.target}</p><div class="score-side opponent"><span>Opponent</span><strong>${m.scores.opponent}</strong><div class="score-pips">${pips(m.scores.opponent, "opponent", m, result)}</div></div>`);
}

/**
 * Generate callout text for match result
 */
const resultMoves: Record<StatKey, string> = {
  power: "a driving throw",
  speed: "a lightning entry",
  technique: "clean technique",
  kumikata: "a dominant grip",
  newaza: "a tight turnover"
};

function callout(m: Match, r: MatchResult, helpers: Helpers): string {
  const move = resultMoves[r.stat] ?? "a well-timed move";
  return r.outcome === "draw" ? `${helpers.nameOf(m.player)} and ${helpers.nameOf(m.opponent)} tie this exchange.` : `${helpers.nameOf(r.outcome === "player" ? m.player : m.opponent)} takes the point with ${move}.`;
}

/**
 * Generate match history strip
 */
function historyStrip(state: GameState): string {
  if (!state.history.length) return "";
  const count = state.history.length;
  return disclosure(`Round history · ${count} ${count === 1 ? "round" : "rounds"}`, `<ol tabindex="0" aria-label="Round history. Use the left and right arrow keys to view all rounds.">${state.history.map((h) => {
    const comparison = h.playerValue !== undefined && h.opponentValue !== undefined
      ? `You ${h.playerValue} · Opponent ${h.opponentValue}`
      : "Details unavailable after restore";
    return `<li class="${h.outcome}"><span>R${h.roundNumber} · ${labels[h.stat]}</span><strong>${esc(h.opponentName ?? "Opponent details unavailable")}</strong><span class="history-values">${comparison}</span><span>${h.outcome === "player" ? "WIN" : h.outcome === "opponent" ? "LOSS" : "DRAW"}</span></li>`;
  }).join("")}</ol>`, "match-history reference-disclosure", "Round history");
}

/**
 * Generic section panel helper
 */
function sectionPanel(
  section: string,
  label: string,
  content: string
): string {
  return surface("section", section, label, content);
}

/**
 * Generate result panel for round outcome
 */
function resultPanel(m: Match, r: MatchResult, helpers: Helpers): string {
  const title = m.phase === "matchOver" ? matchOutcomeCopy[r.outcome] : roundOutcomeCopy[r.outcome];
  const content = `${helpers.eyebrow(title)}<p>You scored <strong>${r.playerValue}</strong> with ${labels[r.stat]}; ${esc(helpers.nameOf(m.opponent))} scored <strong>${r.opponentValue}</strong>.</p><p class="callout">${esc(callout(m, r, helpers))}</p>`;
  return sectionPanel(`result-panel outcome-${r.outcome}`, "Round result", content);
}

/**
 * Generate game screen HTML
 */
export function game(m: Match, state: GameState, helpers: Helpers): string {
  return `<section class="battle-layout" data-phase="${m.phase}">${phaseContent(m, state, helpers)}</section>`;
}

function statChoices(m: Match, state: GameState): string {
  const playerStrengths = strongestStats(m.player);
  const stats = STAT_KEYS.map((stat, i) => {
    const config: ButtonChoiceConfig = {
      label: labels[stat],
      shortcut: String(i + 1),
      value: String(m.player.stats[stat]),
      data: `data-stat="${stat}"`,
      disabled: m.phase !== "selecting" || state.busy || Boolean(state.pendingStat),
      selected: state.result?.stat === stat || state.pendingStat === stat,
      strongest: playerStrengths.includes(stat)
    };
    return buttonChoice(config);
  }).join("");
  return `<section aria-label="Stat selection" class="stats">${stats}</section>`;
}

function commitment(state: GameState): string {
  if (!state.pendingStat) return "";
  return surface("section", "commitment", "Opponent thinking", `<span class="block-cursor" aria-hidden="true">█</span><div><strong>Opponent is sizing you up…</strong><p>Let’s see how your ${labels[state.pendingStat as StatKey]} stacks up.</p></div>`, { ariaLive: "polite" });
}

function matchActions(m: Match, state: GameState): string {
  const action = m.phase === "awaitingNext"
    ? primaryButton("next", "Next round", "Enter", state.busy)
    : m.phase === "matchOver" ? primaryButton("replay", "Replay match", "Enter") : "";
  const quitLabel = m.phase === "matchOver" ? "Change settings" : "Quit match";
  const soundEnabled = getSoundEnabled();
  const sound = utilityButton("sound-enabled", `Sound: ${soundEnabled ? "On" : "Off"}`, soundEnabled);
  return `<span class="match-action-home" hidden></span>${actionRow("Match actions", `${action}${sound}${quietButton("quit", quitLabel, "Esc / Q")}`, `game-actions${m.phase === "matchOver" ? " game-actions--complete" : ""}`, { mobileSticky: true, shortcutScope: "gameplay" })}`;
}

function replayTools(state: GameState): string {
  return disclosure("Replay details", `<div class="replay-tools">${quietButton("copy-seed", "Copy replay seed", "Copy")}<p class="replay-seed">Replay seed: <code>${esc(state.activeSeed)}</code></p>${state.seedMessage ? `<p class="seed-message" role="status">${esc(state.seedMessage)}</p>` : ""}</div>`, "replay-details reference-disclosure");
}

function decisionArea(m: Match, state: GameState): string {
  const scout = state.result ? "" : `<aside class="scout-report" aria-label="Opponent intel"><p><span class="eyebrow">Opponent top two stats</span><strong>${rankedStats(m.opponent).slice(0, 2).map(stat => labels[stat]).join(" / ")}</strong></p>${disclosure("Scouting tip", "<p>Use this as a guide; the opponent’s exact values appear after your pick.</p>", "scout-tip")}</aside>`;
  const glossary = disclosure("What do these stats mean?", "<dl><dt>Kumi-kata</dt><dd>Grip fighting</dd><dt>Ne-waza</dt><dd>Ground work</dd></dl>", "stat-glossary reference-disclosure");
  const decisionGuide = `<p class="decision-guide">Pick one of your judoka’s stats. ${pointRule}</p>`;
  return `<section class="round-decision" aria-labelledby="decision-heading"><h2 id="decision-heading" class="decision-heading">Choose a stat</h2>${scout}${decisionGuide}${statChoices(m, state)}${glossary}</section>`;
}

function fighterPair(m: Match, state: GameState, helpers: Helpers): string {
  const revealOpponent = Boolean(state.pendingStat || state.result);
  const selectedStat = state.result?.stat ?? (state.pendingStat as StatKey | null);
  const open = true;
  return `<section class="head-to-head" aria-label="Head-to-head"><div class="fighter-pair">${fighterCard({ judoka: m.player, side: "player", helpers, result: state.result, selectedStat, revealStats: true, open })}${fighterCard({ judoka: m.opponent, side: "opponent", helpers, result: state.result, selectedStat, revealStats: revealOpponent, open })}</div></section>`;
}

function matchDetails(m: Match, state: GameState, helpers: Helpers): string {
  return disclosure("Judoka and match details", fighterPair(m, state, helpers), "match-details");
}

function supportingDetails(m: Match, state: GameState, helpers: Helpers): string {
  return `${championProgress(m, state, helpers)}${historyStrip(state)}`;
}

function selectingContent(m: Match, state: GameState, helpers: Helpers): string {
  return `<section class="battle-primary" aria-label="Round play">${scoreboard(m, state.result)}${decisionArea(m, state)}${commitment(state)}${matchActions(m, state)}</section>${matchDetails(m, state, helpers)}${supportingDetails(m, state, helpers)}`;
}

function nextRoundContent(m: Match, state: GameState, helpers: Helpers): string {
  const resolved = state.result ? resultPanel(m, state.result, helpers) : "";
  return `<section class="battle-primary" aria-label="Round result">${scoreboard(m, state.result)}${resolved}${matchActions(m, state)}</section>${matchDetails(m, state, helpers)}${supportingDetails(m, state, helpers)}`;
}

function completedMatchContent(m: Match, state: GameState, helpers: Helpers): string {
  const resolved = state.result ? resultPanel(m, state.result, helpers) : "";
  const postMatch = disclosure("Match breakdown", `<div class="post-match-summary">${matchBreakdownContent(m, state)}</div>`, "match-breakdown");
  return `<section class="battle-primary" aria-label="Match result">${scoreboard(m, state.result)}${resolved}${matchTakeaway(m, state)}${matchRewardTakeawayComponent(state.matchProgression, state.matchId, state.profileEpoch)}${matchActions(m, state)}${replayTools(state)}${postMatch}</section>${matchDetails(m, state, helpers)}${supportingDetails(m, state, helpers)}`;
}

function phaseContent(m: Match, state: GameState, helpers: Helpers): string {
  switch (m.phase) {
    case "selecting": return selectingContent(m, state, helpers);
    case "awaitingNext": return nextRoundContent(m, state, helpers);
    case "matchOver": return completedMatchContent(m, state, helpers);
  }
}
