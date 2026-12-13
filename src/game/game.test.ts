import { describe, expect, it } from "vitest";
import { createMatch, matchSummary, nextMatch, selectStat, strongestStats, rankedStats } from "./game";
import type { GameMode, MatchHistoryItem } from "./game";
import type { Judoka } from "../api/types";

const player: Judoka = {
  id: "player", slug: "player", firstname: "Player", surname: "One", country: "Testland", countryCode: "TT", weightClass: "-73",
  stats: { power: 9, speed: 4, technique: 5, kumikata: 6, newaza: 7 }
};
const opponent: Judoka = {
  ...player, id: "opponent", slug: "opponent", firstname: "Opponent",
  stats: { power: 7, speed: 4, technique: 8, kumikata: 6, newaza: 8 }
};
const nextPlayer: Judoka = { ...player, id: "next-player", firstname: "Next" };
const nextOpponent: Judoka = { ...opponent, id: "next-opponent", firstname: "Next opponent" };

function completedMatch(history: MatchHistoryItem[], mode: GameMode = "classic") {
  const scores = history.reduce((total, { outcome }) => ({
    player: total.player + Number(outcome === "player"),
    opponent: total.opponent + Number(outcome === "opponent")
  }), { player: 0, opponent: 0 });
  const winner = scores.player > scores.opponent
    ? "player" as const
    : scores.player < scores.opponent
      ? "opponent" as const
      : null;

  return {
    ...createMatch(player, opponent, 2, history.length, scores, mode),
    phase: "matchOver" as const,
    winner
  };
}

it("identifies each tied best stat for the player's choice markers", () => {
  expect(strongestStats(player)).toEqual(["power"]);
  expect(strongestStats({ ...player, stats: { ...player.stats, technique: 9 } })).toEqual(["power", "technique"]);
});
it("[REQ-UI-004] ranks stats by value and breaks ties in the displayed order", () => {
  expect(rankedStats(opponent)).toEqual(["technique", "newaza", "power", "kumikata", "speed"]);
  expect(rankedStats({ ...player, stats: { power: 8, speed: 8, technique: 8, kumikata: 8, newaza: 8 } }))
    .toEqual(["power", "speed", "technique", "kumikata", "newaza"]);
});
it("awards a point for a higher selected stat and progresses to the next match", () => {
  const result = selectStat(createMatch(player, opponent, 3), "power");
  expect(result.outcome).toBe("player");
  expect(result.match.scores).toEqual({ player: 1, opponent: 0 });
  expect(result.match.phase).toBe("awaitingNext");
  expect(result.match.matchNumber).toBe(1);
});
it("does not award points for a draw", () => {
  const result = selectStat(createMatch(player, opponent, 3), "speed");
  expect(result.outcome).toBe("draw");
  expect(result.match.scores).toEqual({ player: 0, opponent: 0 });
});
it("ends a match when its configured target is reached", () => {
  const result = selectStat(createMatch(player, opponent, 1), "power");
  expect(result.match.phase).toBe("matchOver");
  expect(result.match.winner).toBe("player");
});
it("ends an unresolved match after the twenty-fifth played match", () => {
  const result = selectStat(createMatch(player, opponent, 10, 25, { player: 3, opponent: 3 }), "speed");
  expect(result.match.phase).toBe("matchOver");
  expect(result.match.winner).toBe("draw");
});
it.each([
  ["awaitingNext phase", selectStat(createMatch(player, opponent, 3), "power").match],
  ["matchOver phase", selectStat(createMatch(player, opponent, 1), "power").match]
])("rejects a stat choice in the %s", (_label, match) => {
  expect(() => selectStat(match, "technique")).toThrow("match is not ready for a stat selection");
});
it("replaces both judoka between Classic matches", () => {
  const resolved = selectStat(createMatch(player, opponent, 3, 7, { player: 1, opponent: 1 }), "power").match;

  const next = nextMatch(resolved, nextPlayer, nextOpponent);
  expect(next).toMatchObject({
    player: nextPlayer,
    opponent: nextOpponent,
    target: 3,
    matchNumber: 8,
    scores: { player: 2, opponent: 1 },
    mode: "classic",
    phase: "selecting",
    winner: null
  });
});
it("keeps the player's judoka and replaces the opponent in Champion mode", () => {
  const resolved = selectStat(createMatch(player, opponent, 3, 1, { player: 0, opponent: 0 }, "champion"), "power").match;
  const bufferedOpponent = { ...nextOpponent, id: "buffered-opponent" };

  const next = nextMatch(resolved, nextPlayer, bufferedOpponent);
  expect(next).toMatchObject({
    player,
    opponent: bufferedOpponent,
    target: 3,
    matchNumber: 2,
    scores: { player: 1, opponent: 0 },
    mode: "champion",
    phase: "selecting"
  });
  expect(next.player.id).toBe("player");
  expect(next.opponent.id).toBe("buffered-opponent");
  expect(next.opponent.id).not.toBe(opponent.id);
});
it("formats the score and identifies the most-selected decisive stat", () => {
  const history: MatchHistoryItem[] = [
    { outcome: "player", stat: "technique" },
    { outcome: "player", stat: "power" },
    { outcome: "draw", stat: "power" }
  ];
  const summary = matchSummary(completedMatch(history), history);

  expect(summary).toMatchObject({
    score: "2–0",
    decisiveStat: "power",
  });
});
it("does not identify a decisive stat when selections are tied", () => {
  const history: MatchHistoryItem[] = [
    { outcome: "player", stat: "power" },
    { outcome: "opponent", stat: "technique" }
  ];

  expect(matchSummary(completedMatch(history), history).decisiveStat).toBeNull();
});
describe("matchSummary best-stat ranking (README gameplay contract)", () => {
  it.each([
    {
      scenario: "a clear winner",
      history: [
        { outcome: "player", stat: "power" },
        { outcome: "opponent", stat: "power" },
        { outcome: "player", stat: "power" }
      ] satisfies MatchHistoryItem[],
      bestStat: "power",
      bestStatWins: 2,
      bestStatSelections: 3
    },
    {
      scenario: "equal wins with different success rates",
      history: [
        { outcome: "player", stat: "power" },
        { outcome: "opponent", stat: "power" },
        { outcome: "player", stat: "speed" }
      ] satisfies MatchHistoryItem[],
      bestStat: "speed",
      bestStatWins: 1,
      bestStatSelections: 1
    },
    {
      scenario: "a final tie resolved by displayed stat order",
      history: [
        { outcome: "player", stat: "speed" },
        { outcome: "opponent", stat: "speed" },
        { outcome: "player", stat: "power" },
        { outcome: "opponent", stat: "power" }
      ] satisfies MatchHistoryItem[],
      bestStat: "power",
      bestStatWins: 1,
      bestStatSelections: 2
    },
    {
      scenario: "no wins",
      history: [
        { outcome: "opponent", stat: "technique" },
        { outcome: "draw", stat: "speed" }
      ] satisfies MatchHistoryItem[],
      bestStat: null,
      bestStatWins: 0,
      bestStatSelections: 0
    }
  ])("ranks the best stat for $scenario", ({ history, bestStat, bestStatWins, bestStatSelections }) => {
    const summary = matchSummary(completedMatch(history), history);

    expect(summary.bestStat).toBe(bestStat);
    expect(summary.bestStatWins).toBe(bestStatWins);
    expect(summary.bestStatSelections).toBe(bestStatSelections);
  });
});
it.each([
  {
    scenario: "win–win",
    outcomes: ["player", "player"] as const,
    championStreak: 2
  },
  {
    scenario: "win–loss–win",
    outcomes: ["player", "opponent", "player"] as const,
    championStreak: 1
  },
  {
    scenario: "a streak ending in a loss",
    outcomes: ["player", "player", "opponent"] as const,
    championStreak: 0
  },
  {
    scenario: "a streak ending in a draw",
    outcomes: ["player", "player", "draw"] as const,
    championStreak: 0
  }
])("[REQ-CHAMPION-005] calculates the current streak from trailing round outcomes: $scenario", ({ outcomes, championStreak }) => {
  const history: MatchHistoryItem[] = outcomes.map((outcome) => ({ outcome, stat: "power" }));
  const summary = matchSummary(completedMatch(history, "champion"), history);

  expect(summary.championStreak).toBe(championStreak);
  expect(summary.championRecord?.wins).toBe(outcomes.filter((outcome) => outcome === "player").length);
});

it("reports a Champion run's win, loss, and draw record", () => {
  const history: MatchHistoryItem[] = [
    { outcome: "player", stat: "technique" },
    { outcome: "opponent", stat: "technique" },
    { outcome: "draw", stat: "speed" }
  ];

  expect(matchSummary(completedMatch(history, "champion"), history)).toMatchObject({
    playerWins: 1,
    championRecord: { wins: 1, losses: 1, draws: 1 }
  });
});

it("does not expose Champion-only progress for a Classic Battle", () => {
  const history: MatchHistoryItem[] = [{ outcome: "player", stat: "power" }];
  const summary = matchSummary(completedMatch(history), history);

  expect(summary.championStreak).toBeNull();
  expect(summary.championRecord).toBeNull();
});


describe("match timing contract", () => {
  const timing = {
    startedAt: "2026-12-13T12:00:00.000Z",
    endedAt: null,
    timeLimitMs: 60_000,
    playTimeMs: null
  };

  it("adds timing to created matches and serializes it with match results", () => {
    const match = createMatch(player, opponent, 1, 1, { player: 0, opponent: 0 }, "classic", timing);
    const result = selectStat(match, "power");

    expect(match.timing).toEqual(timing);
    expect(result.match.timing?.endedAt).not.toBeNull();
    expect(JSON.parse(JSON.stringify(result)).match.timing).toEqual(result.match.timing);
  });

  it.each(["classic", "champion"] as const)("preserves timing across %s rounds", mode => {
    const match = createMatch(player, opponent, 3, 1, { player: 0, opponent: 0 }, mode, timing);
    const round = selectStat(match, "power").match;
    const advanced = nextMatch(round, nextPlayer, nextOpponent);

    expect(advanced.timing).toEqual(timing);
  });
});
