import type { MatchProgressionSummary, PlayerProfile, ProgressionRecordStatus } from "../../game/progression";
import { actionButton, quietButton } from "../buttons";
import { metricGridComponent, modalDialogComponent } from "./markup";

export type ProgressionSurfaceStatus = "available" | "unavailable" | "limit-reached";

function winRateLabel(profile: PlayerProfile): string {
  return profile.winRate === null ? "—" : `${Math.round(profile.winRate * 100)}%`;
}

function storageStatusCopy(status: ProgressionSurfaceStatus): string {
  if (status === "unavailable") return "Player progress is unavailable in this browser. Matches remain playable.";
  if (status === "limit-reached") return "Player progress reached its browser storage limit. Reset progress in Game settings to begin a new record.";
  return "";
}

/** Compact profile card reused throughout setup; match score remains a separate game metric. */
export function playerProgressComponent(profile: PlayerProfile, status: ProgressionSurfaceStatus): string {
  const warning = storageStatusCopy(status);
  const metrics = metricGridComponent([
    { label: "Player XP", value: `${profile.totalXp} XP` },
    { label: "Completed matches", value: String(profile.completedMatches) },
    { label: "Match win rate", value: winRateLabel(profile) },
    { label: "Best win streak", value: `${profile.bestMatchWinStreak} ${profile.bestMatchWinStreak === 1 ? "win" : "wins"}` }
  ], "metric-grid");
  return `<section class="player-progress" aria-label="Player progress"><p class="eyebrow">Player progress</p>${metrics}${warning ? `<p class="progression-status" role="status">${warning}</p>` : ""}</section>`;
}

function matchProgressMessage(status: ProgressionRecordStatus | null, matchId: string | null, profileEpoch: string | null): string {
  if (!matchId) return "This saved match was completed before Player XP tracking. No XP was added.";
  if (!profileEpoch) return "Player progress was unavailable when this match started. No XP was added.";
  if (status === "stale-profile") return "Player progress was reset before this match completed. No XP was added.";
  if (status === "invalid-input") return "This match result could not be recorded because its score was invalid. No XP was added.";
  if (status === "limit-reached") return "Player progress could not save this match because browser storage is full. The match is complete.";
  if (status === "unavailable" || status === null) return "Player progress could not be saved in this browser. The match is complete.";
  return "";
}

/** Visible post-match reward cue, deliberately labeled apart from the match score. */
export function matchRewardTakeawayComponent(summary: MatchProgressionSummary | null, matchId: string | null, profileEpoch: string | null): string {
  const warning = matchProgressMessage(summary?.status ?? null, matchId, profileEpoch);
  if (warning) return `<section class="player-xp-takeaway player-xp-unavailable" aria-label="Player XP reward"><span class="eyebrow">Player XP</span><p>${warning}</p></section>`;
  return `<section class="player-xp-takeaway" aria-label="Player XP reward"><span class="eyebrow">Match XP</span><strong>+${summary!.reward!.totalXp} XP</strong><span>Player total: ${summary!.totalXp} XP</span></section>`;
}

/** Itemized, accessible breakdown inside the existing post-match details disclosure. */
export function matchRewardBreakdownComponent(summary: MatchProgressionSummary | null, matchId: string | null, profileEpoch: string | null): string {
  const warning = matchProgressMessage(summary?.status ?? null, matchId, profileEpoch);
  if (warning) return `<section class="player-xp-breakdown" aria-label="Player XP breakdown"><p class="eyebrow">Player progression</p><p>${warning}</p></section>`;

  const reward = summary!.reward!;
  const matchStatus = summary!.status === "already-recorded" ? "Already recorded" : "Added to your player record";
  const items = [
    { label: "Completion", value: `+${reward.completionXp} XP` },
    { label: "Round wins", value: `${reward.roundWins} × 10 = +${reward.roundWinXp} XP` },
    { label: "Victory bonus", value: `+${reward.victoryBonusXp} XP` },
    { label: "Player total", value: `${summary!.totalXp} XP` }
  ];
  return `<section class="player-xp-breakdown" aria-label="Player XP breakdown"><p class="eyebrow">Player progression · ${matchStatus}</p>${metricGridComponent(items)}<p class="progression-footnote">Player XP is separate from the match score.</p></section>`;
}

/** Explicit confirmation before clearing only the anonymous browser profile. */
export function progressionResetDialogComponent(open: boolean): string {
  if (!open) return "";
  return modalDialogComponent({
    id: "reset-progression-dialog",
    labelledBy: "reset-progression-title",
    className: "panel seed-dialog reset-progression-dialog",
    content: `<p class="eyebrow">Player record</p><h2 id="reset-progression-title">Reset player progress?</h2><p>This clears Player XP, match totals, win rate and streak records saved in this browser. Game settings stay as they are. This cannot be undone.</p><div class="dialog-actions">${quietButton("cancel-reset-progress", "Cancel")}${actionButton("confirm-reset-progress", "Reset progress", "primary")}</div>`
  });
}
