import { describe, expect, it } from "vitest";
import { createEmptyPlayerProfile } from "../../game/progression";
import { matchRewardBreakdownComponent, matchRewardTakeawayComponent, playerProgressComponent, progressionResetDialogComponent } from "./player-progression";

describe("Player progression UI components", () => {
  it("shows a compact profile with an explicit win-rate denominator-ready metric", () => {
    const profile = {
      ...createEmptyPlayerProfile("epoch-1"),
      totalXp: 125,
      completedMatches: 3,
      wins: 2,
      winRate: 2 / 3,
      bestMatchWinStreak: 2
    };
    const root = document.createElement("div");
    root.innerHTML = playerProgressComponent(profile, "available");

    expect(root.querySelector('[aria-label="Player progress"]')).not.toBeNull();
    expect(root.querySelector(".player-progress .metric-grid")?.textContent).toContain("125 XP");
    expect(root.querySelector(".player-progress .metric-grid")?.textContent).toContain("67%");
    expect(root.querySelector(".player-progress .metric-grid")?.textContent).toContain("2 wins");
  });

  it("separates the visible match reward from its accessible itemized breakdown", () => {
    const summary = {
      status: "recorded" as const,
      reward: { completionXp: 5, roundWins: 3, roundWinXp: 30, victoryBonusXp: 15, totalXp: 50 },
      totalXp: 50
    };
    const takeaway = document.createElement("div");
    takeaway.innerHTML = matchRewardTakeawayComponent(summary, "match-1", "epoch-1");
    const breakdown = document.createElement("div");
    breakdown.innerHTML = matchRewardBreakdownComponent(summary, "match-1", "epoch-1");

    expect(takeaway.querySelector('[aria-label="Player XP reward"]')?.textContent).toContain("+50 XP");
    expect(takeaway.querySelector('[aria-label="Player XP reward"]')?.textContent).toContain("Player total: 50 XP");
    expect(breakdown.querySelector('[aria-label="Player XP breakdown"]')?.textContent).toContain("3 × 10 = +30 XP");
    expect(breakdown.querySelector('[aria-label="Player XP breakdown"]')?.textContent).toContain("Victory bonus+15 XP");
    expect(breakdown.querySelector('[aria-label="Player XP breakdown"]')?.textContent).toContain("separate from the match score");
  });

  it("explains legacy and unavailable results without claiming XP was earned", () => {
    const legacy = matchRewardTakeawayComponent(null, null, null);
    const unavailable = matchRewardBreakdownComponent({ status: "unavailable", reward: null, totalXp: 0 }, "match-1", "epoch-1");
    const invalid = matchRewardBreakdownComponent({ status: "invalid-input", reward: null, totalXp: 0 }, "match-3", "epoch-1");
    const noStorage = matchRewardTakeawayComponent(null, "match-2", null);

    expect(legacy).toContain("completed before Player XP tracking");
    expect(unavailable).toContain("could not be saved in this browser");
    expect(unavailable).not.toContain("+0 XP");
    expect(invalid).toContain("score was invalid");
    expect(invalid).not.toContain("+0 XP");
    expect(noStorage).toContain("unavailable when this match started");
  });

  it("uses an explicitly labeled native dialog for a deliberate progression reset", () => {
    const root = document.createElement("div");
    root.innerHTML = progressionResetDialogComponent(true);
    const dialog = root.querySelector<HTMLDialogElement>("dialog");

    expect(dialog?.getAttribute("aria-labelledby")).toBe("reset-progression-title");
    expect(dialog?.querySelector("#confirm-reset-progress")?.textContent).toBe("Reset progress");
    expect(dialog?.textContent).toContain("Game settings stay as they are");
    expect(progressionResetDialogComponent(false)).toBe("");
  });
});
