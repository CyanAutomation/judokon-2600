import { beforeEach, describe, expect, it, vi } from "vitest";
import { calculateMatchReward, createProgressionStore, PROGRESSION_EPOCH_KEY, type CompletedMatchInput } from "./progression";

function completion(overrides: Partial<CompletedMatchInput> = {}): CompletedMatchInput {
  return {
    matchId: "match-1",
    profileEpoch: "initial",
    target: 3,
    scores: { player: 3, opponent: 1 },
    winner: "player",
    ...overrides
  };
}

describe("Player XP reward rules", () => {
  it.each([
    { label: "Quick victory", input: completion(), expected: { completionXp: 5, roundWins: 3, roundWinXp: 30, victoryBonusXp: 15, totalXp: 50 } },
    { label: "Medium victory", input: completion({ target: 5, scores: { player: 5, opponent: 3 } }), expected: { completionXp: 5, roundWins: 5, roundWinXp: 50, victoryBonusXp: 25, totalXp: 80 } },
    { label: "Quick defeat", input: completion({ scores: { player: 2, opponent: 3 }, winner: "opponent" }), expected: { completionXp: 5, roundWins: 2, roundWinXp: 20, victoryBonusXp: 0, totalXp: 25 } },
    { label: "draw at the round cap", input: completion({ target: 10, scores: { player: 12, opponent: 12 }, winner: "draw" }), expected: { completionXp: 5, roundWins: 12, roundWinXp: 120, victoryBonusXp: 0, totalXp: 125 } },
    { label: "Long victory", input: completion({ target: 10, scores: { player: 10, opponent: 9 } }), expected: { completionXp: 5, roundWins: 10, roundWinXp: 100, victoryBonusXp: 50, totalXp: 155 } },
  ])("calculates the approved XP breakdown for $label", ({ input, expected }) => {
    expect(calculateMatchReward(input)).toEqual(expected);
  });

  it("rejects incomplete or inconsistent completion data", () => {
    expect(() => calculateMatchReward(completion({ target: 0 }))).toThrow();
    expect(() => calculateMatchReward(completion({ target: 3.5 }))).toThrow();
    expect(() => calculateMatchReward(completion({ scores: { player: -1, opponent: 1 } }))).toThrow();
    expect(() => calculateMatchReward(completion({ winner: "player", scores: { player: 2, opponent: 3 } }))).toThrow();
  });
});

describe("local Player XP store", () => {
  beforeEach(() => localStorage.clear());

  it("records a completed match idempotently by its match ID", () => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const input = completion({ profileEpoch: store.read().profile.epoch! });

    const first = store.recordCompletedMatch(input);
    const retry = store.recordCompletedMatch(input);

    expect(first.status).toBe("recorded");
    expect(retry.status).toBe("already-recorded");
    expect(first.profile.totalXp).toBe(50);
    expect(retry.profile.completedMatches).toBe(1);
  });

  it("keeps concurrent completions with distinct IDs and derives profile metrics", () => {
    let time = 100;
    const firstTab = createProgressionStore(localStorage, { now: () => time });
    const secondTab = createProgressionStore(localStorage, { now: () => time });
    const epoch = firstTab.read().profile.epoch!;

    firstTab.recordCompletedMatch(completion({ matchId: "alpha", profileEpoch: epoch }));
    const duplicateAcrossTabs = secondTab.recordCompletedMatch(completion({ matchId: "alpha", profileEpoch: epoch }));
    expect(duplicateAcrossTabs.status).toBe("already-recorded");
    time = 200;
    secondTab.recordCompletedMatch(completion({ matchId: "beta", profileEpoch: epoch, scores: { player: 2, opponent: 3 }, winner: "opponent" }));
    time = 300;
    firstTab.recordCompletedMatch(completion({ matchId: "gamma", profileEpoch: epoch, scores: { player: 3, opponent: 0 }, winner: "player" }));

    expect(secondTab.read()).toMatchObject({
      status: "available",
      profile: { totalXp: 125, completedMatches: 3, wins: 2, losses: 1, draws: 0, winRate: 2 / 3, currentMatchWinStreak: 1, bestMatchWinStreak: 1 }
    });
  });

  it("counts a draw as a completed match, with the documented win-rate denominator", () => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const epoch = store.read().profile.epoch!;
    store.recordCompletedMatch(completion({ matchId: "draw", profileEpoch: epoch, scores: { player: 2, opponent: 2 }, winner: "draw" }));

    expect(store.read().profile).toMatchObject({ completedMatches: 1, wins: 0, draws: 1, losses: 0, winRate: 0, currentMatchWinStreak: 0 });
  });

  it("resets only progression and rejects a pre-reset match completion", () => {
    const store = createProgressionStore(localStorage, { createId: () => "reset-epoch", now: () => 100 });
    localStorage.setItem("judokon.soundEnabled", "true");
    const oldEpoch = store.read().profile.epoch!;
    store.recordCompletedMatch(completion({ profileEpoch: oldEpoch }));

    const reset = store.reset();
    const stale = store.recordCompletedMatch(completion({ matchId: "old-match", profileEpoch: oldEpoch }));

    expect(reset.profile).toMatchObject({ epoch: "reset-epoch", totalXp: 0, completedMatches: 0 });
    expect(stale.status).toBe("stale-profile");
    expect(store.read().profile.totalXp).toBe(0);
    expect(localStorage.getItem("judokon.soundEnabled")).toBe("true");
  });

  it("fails closed when browser storage is unavailable", () => {
    const store = createProgressionStore(null);
    expect(store.read().status).toBe("unavailable");
    expect(store.recordCompletedMatch(completion({ profileEpoch: null })).status).toBe("unavailable");
    expect(store.reset().status).toBe("unavailable");
  });

  it.each([
    ["non-integer target", completion({ target: 3.5 })],
    ["negative score", completion({ scores: { player: -1, opponent: 1 }, winner: "opponent" })],
    ["inconsistent winner", completion({ scores: { player: 2, opponent: 3 }, winner: "player" })],
    ["empty match ID", completion({ matchId: "" })],
    ["whitespace match ID", completion({ matchId: "  " })],
    ["non-string match ID", { ...completion(), matchId: 42 } as unknown as CompletedMatchInput]
  ])("returns an invalid-input result for %s without persisting a reward", (_label, input) => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const epoch = store.read().profile.epoch!;
    const attempt = { ...input, profileEpoch: epoch };

    expect(() => store.recordCompletedMatch(attempt)).not.toThrow();
    const result = store.recordCompletedMatch(attempt);

    expect(result).toMatchObject({ status: "invalid-input", reward: null, profile: { totalXp: 0, completedMatches: 0 } });
    expect(Object.keys(localStorage).filter(key => key.startsWith("judokon.playerProgression.match.v1:"))).toEqual([]);
  });

  it("validates input even when local storage is unavailable", () => {
    const store = createProgressionStore(null);

    const invalid = store.recordCompletedMatch(completion({ profileEpoch: null, target: 0 }));
    const valid = store.recordCompletedMatch(completion({ profileEpoch: null }));

    expect(invalid).toMatchObject({ status: "invalid-input", reward: null });
    expect(valid.status).toBe("unavailable");
  });

  it("distinguishes invalid input from a storage write failure without awarding XP", () => {
    const setItem = vi.fn(() => { throw new DOMException("Quota exceeded", "QuotaExceededError"); });
    const storage = {
      get length() { return localStorage.length; },
      key: (index: number) => localStorage.key(index),
      getItem: (key: string) => localStorage.getItem(key),
      setItem,
      removeItem: (key: string) => localStorage.removeItem(key),
      clear: () => localStorage.clear()
    } as Storage;
    const store = createProgressionStore(storage, { now: () => 100 });

    const invalid = store.recordCompletedMatch(completion({ profileEpoch: "initial", matchId: "" }));
    const failedWrite = store.recordCompletedMatch(completion({ profileEpoch: "initial" }));

    expect(invalid).toMatchObject({ status: "invalid-input", reward: null, profile: { totalXp: 0 } });
    expect(failedWrite).toMatchObject({ status: "unavailable", reward: null, profile: { totalXp: 0 } });
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(Object.keys(localStorage).filter(key => key.startsWith("judokon.playerProgression.match.v1:"))).toEqual([]);
  });

  it("reports when reset cannot switch the profile epoch and keeps the readable record", () => {
    const storage = {
      get length() { return localStorage.length; },
      key: (index: number) => localStorage.key(index),
      getItem: (key: string) => localStorage.getItem(key),
      setItem: (key: string, value: string) => {
        if (key === PROGRESSION_EPOCH_KEY) throw new DOMException("Quota exceeded", "QuotaExceededError");
        localStorage.setItem(key, value);
      },
      removeItem: (key: string) => localStorage.removeItem(key),
      clear: () => localStorage.clear()
    } as Storage;
    const store = createProgressionStore(storage, { now: () => 100 });
    store.recordCompletedMatch(completion({ profileEpoch: store.read().profile.epoch! }));

    const reset = store.reset();

    expect(reset.status).toBe("unavailable");
    expect(reset.profile).toMatchObject({ totalXp: 50, completedMatches: 1 });
  });

  it("keeps the record set bounded without evicting IDs needed for idempotency", () => {
    const store = createProgressionStore(localStorage, { maxRecords: 1, now: () => 100 });
    const epoch = store.read().profile.epoch!;
    store.recordCompletedMatch(completion({ matchId: "first", profileEpoch: epoch }));

    const full = store.recordCompletedMatch(completion({ matchId: "second", profileEpoch: epoch }));
    const duplicate = store.recordCompletedMatch(completion({ matchId: "first", profileEpoch: epoch }));

    expect(full.status).toBe("limit-reached");
    expect(duplicate.status).toBe("already-recorded");
    expect(store.read().profile).toMatchObject({ completedMatches: 1, totalXp: 50 });
  });
});
