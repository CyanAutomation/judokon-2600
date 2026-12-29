import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGameState, loadSavedGameState } from "../state";
import { createProgressionStore, recordFinishedMatch, type ProgressionStore } from "./progression";
import { resolve, requestQuit, MATCH_RESOLUTION_DELAY_MS, type OrchestratorDeps } from "./orchestrator";
import { createMockMatch } from "../test/mocks";

function winningMatch(target = 1) {
  return createMockMatch({
    target,
    player: { ...createMockMatch().player, stats: { power: 9, speed: 4, technique: 5, kumikata: 6, newaza: 7 } },
    opponent: { ...createMockMatch().opponent, stats: { power: 3, speed: 5, technique: 5, kumikata: 6, newaza: 7 } }
  });
}

function deps(progressionStore: ProgressionStore): OrchestratorDeps {
  return { client: {}, render: vi.fn(), progressionStore } as unknown as OrchestratorDeps;
}

describe("authoritative match progression transitions", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => vi.useRealTimers());

  it("records exactly once when the terminal round resolves and persists the match identity", () => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const state = createGameState();
    state.match = winningMatch();
    state.matchId = "completed-match";
    state.profileEpoch = store.read().profile.epoch;

    resolve(state, state.match, "power", deps(store));
    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);

    expect(state.match).toMatchObject({ phase: "matchOver", scores: { player: 1, opponent: 0 }, winner: "player" });
    expect(state.matchProgression).toMatchObject({ status: "recorded", reward: { totalXp: 20 }, totalXp: 20 });
    expect(state.playerProfile).toMatchObject({ totalXp: 20, completedMatches: 1, wins: 1 });
    expect(loadSavedGameState()).toMatchObject({ matchId: "completed-match", profileEpoch: "initial" });

    const saved = loadSavedGameState();
    const retry = recordFinishedMatch(store, saved?.matchId ?? null, saved?.profileEpoch ?? null, saved?.match ?? null);
    expect(retry?.status).toBe("already-recorded");
    expect(store.read().profile.completedMatches).toBe(1);
  });

  it("ignores a delayed callback from an old match after a replay starts", () => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const state = createGameState();
    const oldMatch = winningMatch();
    const newMatch = winningMatch();
    state.match = oldMatch;
    state.matchId = "old-match";
    state.profileEpoch = store.read().profile.epoch;
    const orchestrator = deps(store);

    resolve(state, oldMatch, "power", orchestrator);
    state.match = newMatch;
    state.matchId = "replay-match";
    state.pendingStat = null;
    resolve(state, newMatch, "power", orchestrator);
    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);

    expect(state.match).toMatchObject({ phase: "matchOver", scores: { player: 1, opponent: 0 } });
    expect(state.matchId).toBe("replay-match");
    expect(state.history).toHaveLength(1);
    expect(store.read().profile.completedMatches).toBe(1);
  });

  it("does not award XP on quit and keeps the same identity when Undo restores the match", () => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const state = createGameState();
    state.match = winningMatch(3);
    state.matchId = "undo-match";
    state.profileEpoch = store.read().profile.epoch;
    let undo: (() => void) | undefined;
    const orchestrator = {
      ...deps(store),
      notify: (notice: { action?: { run: () => void } }) => { undo = notice.action?.run; }
    } as OrchestratorDeps;

    requestQuit(state, orchestrator);
    expect(state.matchId).toBeNull();
    expect(store.read().profile.completedMatches).toBe(0);
    undo?.();

    expect(state.matchId).toBe("undo-match");
    expect(state.match?.phase).toBe("selecting");
    expect(store.read().profile.completedMatches).toBe(0);
  });

  it("keeps the completed game playable when progression storage writes fail", () => {
    const failingStorage = {
      get length() { return 0; },
      key: () => null,
      getItem: () => null,
      setItem: () => { throw new DOMException("Quota exceeded", "QuotaExceededError"); },
      removeItem: () => undefined,
      clear: () => undefined
    } as unknown as Storage;
    const store = createProgressionStore(failingStorage);
    const state = createGameState();
    state.match = winningMatch();
    state.matchId = "storage-failure-match";
    state.profileEpoch = store.read().profile.epoch;

    resolve(state, state.match, "power", deps(store));
    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);

    expect(state.match?.phase).toBe("matchOver");
    expect(state.errorMessage).toBe("");
    expect(state.matchProgression?.status).toBe("unavailable");
  });

  it("keeps an invalid terminal score from throwing or adding a player reward", () => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const state = createGameState();
    state.match = winningMatch(0);
    state.matchId = "invalid-terminal-score";
    state.profileEpoch = store.read().profile.epoch;

    resolve(state, state.match, "power", deps(store));

    expect(() => vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS)).not.toThrow();
    expect(state.match?.phase).toBe("matchOver");
    expect(state.matchProgression).toMatchObject({ status: "invalid-input", reward: null, totalXp: 0 });
    expect(state.playerProfile.completedMatches).toBe(0);
  });

  it("returns an invalid-input summary for an empty completion identity", () => {
    const store = createProgressionStore(localStorage, { now: () => 100 });
    const completed = { ...winningMatch(), phase: "matchOver" as const, winner: "player" as const, scores: { player: 1, opponent: 0 } };

    const summary = recordFinishedMatch(store, "", store.read().profile.epoch, completed);

    expect(summary).toMatchObject({ status: "invalid-input", reward: null, totalXp: 0 });
    expect(store.read().profile.completedMatches).toBe(0);
  });

  it("does not probe localStorage while importing the orchestrator without an injected store", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
    if (!descriptor?.get) throw new Error("jsdom localStorage getter is unavailable");
    const localStorageGetter = vi.fn(() => descriptor.get?.call(window) as Storage);
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      enumerable: descriptor.enumerable,
      get: localStorageGetter
    });

    try {
      vi.resetModules();
      const orchestrator = await import("./orchestrator");
      expect(localStorageGetter).not.toHaveBeenCalled();

      const state = createGameState();
      state.match = winningMatch();
      state.matchId = "lazy-default-store";
      state.profileEpoch = "initial";
      orchestrator.resolve(state, state.match, "power", { client: {}, render: vi.fn() } as unknown as OrchestratorDeps);
      vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);

      expect(localStorageGetter).toHaveBeenCalled();
      expect(state.matchProgression).toMatchObject({ status: "recorded", reward: { totalXp: 20 } });
    } finally {
      vi.resetModules();
      Object.defineProperty(window, "localStorage", descriptor);
    }
  });
});
