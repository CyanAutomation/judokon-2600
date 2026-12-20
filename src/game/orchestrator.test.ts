import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Judoka } from "../api/types";
import { createGameState, saveGameState } from "../state";
import { clearAndExit, draw, next, resolve, requestQuit, start, MATCH_RESOLUTION_DELAY_MS, handleSetupStepClick, handleOpenSeedModal, handleCloseSeedModal, handleSaveReplaySeed, handleToggleSound, handleKeyboardMoveCursor, type OrchestratorDeps } from "./orchestrator";
import { createMatch } from "./game";
import { createSnackbar } from "../ui/snackbar";
import { OFFLINE_DRAW_MESSAGE, OFFLINE_NEXT_ROUND_MESSAGE } from "../ui/offlineRecovery";
import type { TacticalAssessmentResult } from "./tacticalAssessment";
import type { TacticalFeatures } from "./tacticalAssessment";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function judoka(id: string): Judoka {
  return {
    id,
    slug: id,
    firstname: id,
    surname: "Fighter",
    country: "Japan",
    countryCode: "JP",
    weightClass: "-73",
    stats: { power: 5, speed: 5, technique: 5, kumikata: 5, newaza: 5 }
  };
}

describe("draw operation ordering", () => {
  beforeEach(() => sessionStorage.clear());

  it("ignores an older draw that resolves after the newest draw", async () => {
    const older = deferred<Judoka[]>();
    const newer = deferred<Judoka[]>();
    const client = { drawBatch: vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise) };
    const render = vi.fn();
    const onMatchReady = vi.fn();
    const state = createGameState();
    state.activeSeed = "older-seed";
    state.target = 3;
    state.mode = "classic";
    state.activeWeight = "-73";
    const deps = { client, render, onMatchReady } as unknown as OrchestratorDeps;

    const olderDraw = draw(state, deps);
    state.activeSeed = "newer-seed";
    state.target = 10;
    state.mode = "champion";
    state.activeWeight = "-90";
    const newerDraw = draw(state, deps);

    newer.resolve(Array.from({ length: 6 }, (_, index) => judoka(`new-${index}`)));
    await newerDraw;
    const persisted = sessionStorage.getItem("judokon.activeMatch.v1");

    older.resolve(Array.from({ length: 6 }, (_, index) => judoka(`old-${index}`)));
    await olderDraw;

    expect(client.drawBatch).toHaveBeenNthCalledWith(1, "older-seed", 6, "-73", undefined);
    expect(client.drawBatch).toHaveBeenNthCalledWith(2, "newer-seed", 6, "-90", undefined);
    expect(state.match).toMatchObject({ player: { id: "new-0" }, opponent: { id: "new-1" }, target: 10, mode: "champion" });
    expect(state.errorMessage).toBe("");
    expect(state.busy).toBe(false);
    expect(sessionStorage.getItem("judokon.activeMatch.v1")).toBe(persisted);
    expect(persisted).toContain("new-0");
    expect(persisted).not.toContain("old-0");
    expect(onMatchReady).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledTimes(3);
  });

  it("keeps the newest error when an older draw later succeeds", async () => {
    const older = deferred<Judoka[]>();
    const newer = deferred<Judoka[]>();
    const client = { drawBatch: vi.fn().mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise) };
    const onMatchReady = vi.fn();
    const state = createGameState();
    state.activeSeed = "older";
    const deps = { client, render: vi.fn(), onMatchReady } as unknown as OrchestratorDeps;

    const olderDraw = draw(state, deps);
    state.activeSeed = "newer";
    const newerDraw = draw(state, deps);
    newer.reject(new Error("newest failed"));
    await newerDraw;
    older.resolve(Array.from({ length: 6 }, (_, index) => judoka(`old-${index}`)));
    await olderDraw;

    expect(state.match).toBeNull();
    expect(state.errorMessage).toBe("newest failed. Check your connection and try again.");
    expect(state.busy).toBe(false);
    expect(sessionStorage.getItem("judokon.activeMatch.v1")).toBeNull();
    expect(onMatchReady).not.toHaveBeenCalled();
  });

  it("keeps the offline draw message if connectivity returns before the request fails", async () => {
    const pendingDraw = deferred<Judoka[]>();
    const client = { drawBatch: vi.fn(() => pendingDraw.promise) };
    const state = createGameState();
    state.activeSeed = "offline-start";
    const navigatorState = { onLine: false };
    vi.stubGlobal("navigator", navigatorState);
    const deps = { client, render: vi.fn() } as unknown as OrchestratorDeps;

    const drawPromise = draw(state, deps);
    navigatorState.onLine = true;
    pendingDraw.reject(new Error("Unable to connect to the Budokon API: Failed to fetch"));
    await drawPromise;

    expect(state.errorMessage).toBe(OFFLINE_DRAW_MESSAGE);
  });
});

describe("next-round draws", () => {
  beforeEach(() => sessionStorage.clear());

  it("returns focus to gameplay after advancing to the next round", async () => {
    const match = {
      player: judoka("current-player"),
      opponent: judoka("current-opponent"),
      target: 3,
      matchNumber: 1,
      scores: { player: 1, opponent: 0 },
      mode: "classic" as const,
      phase: "awaitingNext" as const,
      winner: null
    };
    const state = createGameState();
    state.activeSeed = "focus-next-round";
    state.match = match;
    state.drawBuffer = [judoka("next-player"), judoka("next-opponent")];
    const app = document.createElement("div");
    app.id = "app";
    document.body.append(app);
    const render = vi.fn(() => {
      app.innerHTML = '<main id="game" tabindex="-1" data-keyboard-shortcut-scope="gameplay"></main>';
    });
    const onMatchReady = () => app.querySelector<HTMLElement>("#game")?.focus();
    const deps = { client: {}, render, onMatchReady } as unknown as OrchestratorDeps;

    try {
      await next(state, match, deps);

      expect(state.match?.phase).toBe("selecting");
      expect(document.activeElement).toBe(app.querySelector("#game"));
      expect(render).toHaveBeenCalledTimes(2);
    } finally {
      app.remove();
    }
  });

  it("refills a one-fighter Classic buffer and advances and saves only once", async () => {
    const buffered = judoka("buffered");
    const replacements = Array.from({ length: 6 }, (_, index) => judoka(`replacement-${index}`));
    const client = { drawBatch: vi.fn().mockResolvedValue(replacements) };
    const match = {
      player: judoka("current-player"),
      opponent: judoka("current-opponent"),
      target: 3,
      matchNumber: 4,
      scores: { player: 2, opponent: 1 },
      mode: "classic" as const,
      phase: "awaitingNext" as const,
      winner: null
    };
    const state = createGameState();
    state.activeSeed = "classic-run";
    state.activeWeight = "-73";
    state.match = match;
    state.mode = "classic";
    state.drawBuffer = [buffered];
    const render = vi.fn();
    const deps = { client, render } as unknown as OrchestratorDeps;
    const saveSpy = vi.spyOn(Storage.prototype, "setItem");

    const firstTransition = next(state, match, deps);
    const duplicateTransition = next(state, match, deps);
    await Promise.all([firstTransition, duplicateTransition]);

    expect(client.drawBatch).toHaveBeenCalledOnce();
    expect(client.drawBatch).toHaveBeenCalledWith("classic-run:buffer:5", 6, "-73", undefined);
    expect(state.match).toMatchObject({
      player: { id: "replacement-0" },
      opponent: { id: "replacement-1" },
      matchNumber: 5,
      phase: "selecting"
    });
    expect(state.drawBuffer.map(({ id }) => id)).toEqual([
      "replacement-2",
      "replacement-3",
      "replacement-4",
      "replacement-5"
    ]);
    expect(state.drawBuffer).not.toContain(buffered);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("preserves the current match after a failed refill and advances after retry", async () => {
    const replacements = Array.from({ length: 6 }, (_, index) => judoka(`recovery-${index}`));
    const client = {
      drawBatch: vi.fn()
        .mockRejectedValueOnce(new Error("Budokon API is temporarily unavailable (HTTP 503). Try again shortly."))
        .mockResolvedValueOnce(replacements)
    };
    const match = {
      player: judoka("current-player"),
      opponent: judoka("current-opponent"),
      target: 10,
      matchNumber: 3,
      scores: { player: 2, opponent: 1 },
      mode: "classic" as const,
      phase: "awaitingNext" as const,
      winner: null
    };
    const state = createGameState();
    state.activeSeed = "recover-buffer";
    state.activeWeight = "-73";
    state.match = match;
    state.mode = "classic";
    state.drawBuffer = [];
    const deps = { client, render: vi.fn() } as unknown as OrchestratorDeps;

    await next(state, match, deps);

    expect(state.match).toBe(match);
    expect(state.match?.scores).toEqual({ player: 2, opponent: 1 });
    expect(state.drawBuffer).toEqual([]);
    expect(state.errorMessage).toContain("temporarily unavailable (HTTP 503)");
    expect(state.busy).toBe(false);

    await next(state, match, deps);

    expect(client.drawBatch).toHaveBeenCalledTimes(2);
    expect(state.match).toMatchObject({
      player: { id: "recovery-0" },
      opponent: { id: "recovery-1" },
      matchNumber: 4,
      phase: "selecting"
    });
    expect(state.drawBuffer.map(({ id }) => id)).toEqual([
      "recovery-2",
      "recovery-3",
      "recovery-4",
      "recovery-5"
    ]);
    expect(state.errorMessage).toBe("");
    expect(state.busy).toBe(false);
  });

  it("keeps the offline next-round message if connectivity returns before the request fails", async () => {
    const pendingDraw = deferred<Judoka[]>();
    const client = { drawBatch: vi.fn(() => pendingDraw.promise) };
    const match = {
      player: judoka("current-player"),
      opponent: judoka("current-opponent"),
      target: 3,
      matchNumber: 4,
      scores: { player: 2, opponent: 1 },
      mode: "classic" as const,
      phase: "awaitingNext" as const,
      winner: null
    };
    const state = createGameState();
    state.activeSeed = "offline-next";
    state.match = match;
    state.mode = "classic";
    state.drawBuffer = [judoka("last-buffered")];
    const navigatorState = { onLine: false };
    vi.stubGlobal("navigator", navigatorState);
    const deps = { client, render: vi.fn() } as unknown as OrchestratorDeps;

    const nextPromise = next(state, match, deps);
    navigatorState.onLine = true;
    pendingDraw.reject(new Error("Unable to connect to the Budokon API: Failed to fetch"));
    await nextPromise;

    expect(state.errorMessage).toBe(OFFLINE_NEXT_ROUND_MESSAGE);
  });

  it("uses a two-fighter Classic buffer without refilling it", async () => {
    const client = { drawBatch: vi.fn() };
    const match = {
      player: judoka("current-player"),
      opponent: judoka("current-opponent"),
      target: 3,
      matchNumber: 2,
      scores: { player: 1, opponent: 0 },
      mode: "classic" as const,
      phase: "awaitingNext" as const,
      winner: null
    };
    const state = createGameState();
    state.activeSeed = "classic-buffered-run";
    state.match = match;
    state.mode = "classic";
    state.drawBuffer = [judoka("next-player"), judoka("next-opponent")];
    const deps = { client, render: vi.fn() } as unknown as OrchestratorDeps;

    await next(state, match, deps);

    expect(client.drawBatch).not.toHaveBeenCalled();
    expect(state.match).toMatchObject({
      player: { id: "next-player" },
      opponent: { id: "next-opponent" },
      matchNumber: 3,
      phase: "selecting"
    });
    expect(state.drawBuffer).toEqual([]);
  });

  it("refills a depleted Champion buffer without redrawing either current fighter", async () => {
    const champion = judoka("champion");
    const lastOpponent = judoka("last-opponent");
    const replacements = Array.from({ length: 5 }, (_, index) => judoka(`replacement-${index}`));
    const client = { drawBatch: vi.fn().mockResolvedValue(replacements) };
    const match = {
      player: champion,
      opponent: lastOpponent,
      target: 3,
      matchNumber: 4,
      scores: { player: 2, opponent: 1 },
      mode: "champion" as const,
      phase: "awaitingNext" as const,
      winner: null
    };
    const state = createGameState();
    state.activeSeed = "champion-run";
    state.activeWeight = "-73";
    state.match = match;
    state.mode = "champion";
    state.drawBuffer = [];
    const deps = { client, render: vi.fn() } as unknown as OrchestratorDeps;

    await next(state, match, deps);

    expect(client.drawBatch).toHaveBeenCalledOnce();
    expect(client.drawBatch).toHaveBeenCalledWith(
      "champion-run:buffer:5",
      5,
      "-73",
      [champion.id, lastOpponent.id]
    );
    expect(state.match).toMatchObject({
      player: { id: champion.id },
      opponent: { id: "replacement-0" },
      matchNumber: 5,
      phase: "selecting"
    });
    expect(state.drawBuffer.map(({ id }) => id)).toEqual([
      "replacement-1",
      "replacement-2",
      "replacement-3",
      "replacement-4"
    ]);
  });
});

describe("quit undo", () => {
  beforeEach(() => sessionStorage.clear());

  it("[REQ-GAME-023] offers Undo and restores a stable match with pending choice cleared", () => {
    const state = createGameState();
    const match = createMatch(judoka("player"), judoka("opponent"), 3);
    state.match = match;
    state.activeSeed = "undo-seed";
    state.drawBuffer = [judoka("buffered")];
    state.history = [{ stat: "power", outcome: "player", roundNumber: 1 }];
    saveGameState(state);
    state.pendingStat = "technique";
    const notify = vi.fn();
    const render = vi.fn();
    const clearNotices = vi.fn();
    const deps = { client: {}, render, notify, clearNotices } as unknown as OrchestratorDeps;

    requestQuit(state, deps);

    expect(state.match).toBeNull();
    expect(sessionStorage.getItem("judokon.activeMatch.v1")).toBeNull();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({
      key: "quit-match",
      message: expect.stringContaining("Match quit"),
      action: expect.objectContaining({ label: "Undo quit", run: expect.any(Function) })
    }));
    expect(clearNotices).toHaveBeenCalledOnce();

    notify.mock.calls[0]![0].action!.run();

    expect(state.match).toBe(match);
    expect(state.pendingStat).toBeNull();
    expect(state.history).toEqual([{ stat: "power", outcome: "player", roundNumber: 1 }]);
    expect(state.drawBuffer.map(({ id }) => id)).toEqual(["buffered"]);
    expect(sessionStorage.getItem("judokon.activeMatch.v1")).toContain("undo-seed");
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("ignores an undo callback after a new draw has started, even with the same seed", async () => {
    const state = createGameState();
    state.match = createMatch(judoka("old-player"), judoka("old-opponent"), 3);
    state.activeSeed = "same-seed";
    state.history = [{ stat: "power", outcome: "player", roundNumber: 1 }];
    const pendingDraw = deferred<Judoka[]>();
    const notify = vi.fn();
    const deps = {
      client: { drawBatch: vi.fn(() => pendingDraw.promise) },
      render: vi.fn(),
      notify,
      clearNotices: vi.fn()
    } as unknown as OrchestratorDeps;

    requestQuit(state, deps);
    const undo = notify.mock.calls[0]![0].action!.run;
    const newGame = start(state, deps, 3, "same-seed");

    expect(state.match).toBeNull();
    expect(state.busy).toBe(true);
    expect(state.history).toEqual([]);
    undo();
    expect(state.busy).toBe(true);
    expect(state.history).toEqual([]);

    pendingDraw.resolve([
      judoka("new-player"),
      judoka("new-opponent"),
      judoka("buffer-1"),
      judoka("buffer-2"),
      judoka("buffer-3"),
      judoka("buffer-4")
    ]);
    await newGame;

    expect(state.match?.player.id).toBe("new-player");
    expect(state.history).toEqual([]);
  });
});

describe("focus across game screen transitions", () => {
  it("focuses the saved mode choice when returning to setup", () => {
    const app = document.createElement("div");
    app.id = "app";
    document.body.append(app);
    const state = createGameState();
    state.mode = "champion";
    const deps = {
      client: {},
      render: () => { app.innerHTML = '<input id="mode-classic"><input id="mode-champion">'; }
    } as unknown as OrchestratorDeps;

    try {
      clearAndExit(state, deps);

      expect(document.activeElement).toBe(app.querySelector("#mode-champion"));
      expect(state.setupStep).toBe("mode");
    } finally {
      app.remove();
    }
  });

  it("restores focus into the new setup screen when clearing a focused snackbar", () => {
    const app = document.createElement("main");
    app.id = "app-under-test";
    app.innerHTML = '<button id="old-game-control">Old game control</button>';
    const host = document.createElement("div");
    document.body.append(app, host);
    const notifications = createSnackbar(host);

    try {
      app.querySelector<HTMLButtonElement>("#old-game-control")!.focus();
      notifications.show({ key: "notes", message: "Dojo notes ready.", duration: 8000 });
      host.querySelector<HTMLButtonElement>("[data-dismiss]")!.focus();

      const deps = {
        client: {},
        render: () => { app.innerHTML = '<input id="mode-classic"><button id="seed-button">Replay seed</button>'; },
        clearNotices: () => notifications.clear()
      } as unknown as OrchestratorDeps;
      clearAndExit(createGameState(), deps);

      expect(document.activeElement).toBe(app.querySelector("#mode-classic"));
    } finally {
      notifications.dispose();
      app.remove();
      host.remove();
    }
  });
});

describe("optional post-match assessment", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
  });

  it("keeps deterministic resolution immediate while an assessment is pending", async () => {
    const player = judoka("player");
    const opponent = { ...judoka("opponent"), stats: { ...judoka("opponent").stats, power: 0 } };
    const match = {
      player,
      opponent,
      target: 1,
      matchNumber: 1,
      scores: { player: 0, opponent: 0 },
      mode: "classic" as const,
      phase: "selecting" as const,
      winner: null
    };
    const state = createGameState();
    state.match = match;
    const pending = deferred<TacticalAssessmentResult>();
    let assessedFeatures: TacticalFeatures | undefined;
    const assessTactics = vi.fn((features: TacticalFeatures) => {
      assessedFeatures = features;
      return pending.promise;
    });
    const deps = { client: {}, render: vi.fn(), assessTactics } as unknown as OrchestratorDeps;

    resolve(state, match, "power", deps);
    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);

    expect(state.match?.phase).toBe("matchOver");
    expect(state.match?.scores).toEqual({ player: 1, opponent: 0 });
    expect(state.result?.outcome).toBe("player");
    expect(sessionStorage.getItem("judokon.activeMatch.v1")).not.toContain("tacticalAssessment");

    await Promise.resolve();
    expect(assessTactics).toHaveBeenCalledOnce();
    expect(assessedFeatures).toMatchObject({
      rounds: 1,
      score: { player: 1, opponent: 0 },
      selections: { power: { selected: 1, wins: 1 } }
    });

    pending.resolve({ assessment: { adaptation: true } });
    await Promise.resolve();
    await Promise.resolve();
    expect(state.tacticalAssessment).toEqual({ adaptation: true });
  });

  it("ignores an assessment when a newer game operation starts", async () => {
    const player = judoka("player");
    const opponent = { ...judoka("opponent"), stats: { ...judoka("opponent").stats, power: 0 } };
    const state = createGameState();
    state.match = {
      player,
      opponent,
      target: 1,
      matchNumber: 1,
      scores: { player: 0, opponent: 0 },
      mode: "classic",
      phase: "selecting",
      winner: null
    };
    const assessment = deferred<TacticalAssessmentResult>();
    const nextDraw = deferred<Judoka[]>();
    const deps = {
      client: { drawBatch: vi.fn(() => nextDraw.promise) },
      render: vi.fn(),
      assessTactics: vi.fn(() => assessment.promise)
    } as unknown as OrchestratorDeps;

    resolve(state, state.match, "power", deps);
    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);
    await Promise.resolve();
    const pendingDraw = draw(state, deps);

    assessment.resolve({ assessment: { adaptation: true } });
    await Promise.resolve();
    await Promise.resolve();

    expect(state.tacticalAssessment).toBeNull();
    nextDraw.resolve(Array.from({ length: 6 }, (_, index) => judoka(`next-${index}`)));
    await pendingDraw;
  });

  it("shows a useful optional-service message when tactical insight is not configured", async () => {
    const player = judoka("player");
    const opponent = { ...judoka("opponent"), stats: { ...judoka("opponent").stats, power: 0 } };
    const state = createGameState();
    state.match = {
      player,
      opponent,
      target: 1,
      matchNumber: 1,
      scores: { player: 0, opponent: 0 },
      mode: "classic",
      phase: "selecting",
      winner: null
    };
    const render = vi.fn();
    const deps = {
      client: {},
      render,
      assessTactics: vi.fn(async () => ({ assessment: null, issue: "not_configured" as const }))
    } as unknown as OrchestratorDeps;

    resolve(state, state.match, "power", deps);
    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);
    await Promise.resolve();
    await Promise.resolve();

    expect(state.match?.phase).toBe("matchOver");
    expect(state.result?.outcome).toBe("player");
    expect(state.errorMessage).toBe("");
    expect(state.tacticalIssue).toBe("Optional Dojo notes are unavailable. Your match summary is still available.");
    expect(render).toHaveBeenCalled();
  });
});

describe("event handlers", () => {
  beforeEach(() => sessionStorage.clear());

  it("handleSetupStepClick updates step and cursor", () => {
    const state = createGameState();
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleSetupStepClick(state, "length", deps);

    expect(state.setupStep).toBe("length");
    expect(state.setupCursor).toBe(state.lengthIndex);
    expect(render).toHaveBeenCalledOnce();
  });

  it("returns to settings with the saved game mode highlighted", () => {
    const state = createGameState();
    state.mode = "champion";
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    clearAndExit(state, deps);

    expect(state.setupStep).toBe("mode");
    expect(state.setupCursor).toBe(1);
    expect(render).toHaveBeenCalledOnce();
  });

  it("opens a setup step with its currently saved choice highlighted", () => {
    const state = createGameState();
    state.mode = "champion";
    document.body.innerHTML = '<input id="mode-classic"><input id="mode-champion">';
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleSetupStepClick(state, "mode", deps);

    expect(state.setupCursor).toBe(1);
    expect(document.activeElement).toBe(document.querySelector("#mode-champion"));
    document.body.innerHTML = "";
  });

  it("focuses the saved division and match length when reopening those steps", () => {
    const state = createGameState();
    state.division = "weight";
    state.lengthIndex = 1;
    document.body.innerHTML = '<input id="division-absolute"><input id="division-weight"><input id="length-5">';
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleSetupStepClick(state, "division", deps);
    expect(document.activeElement).toBe(document.querySelector("#division-weight"));

    handleSetupStepClick(state, "length", deps);
    expect(document.activeElement).toBe(document.querySelector("#length-5"));
    document.body.innerHTML = "";
  });

  it("handleOpenSeedModal sets modal state and draft", () => {
    const state = createGameState();
    state.replaySeed = "test-seed";
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleOpenSeedModal(state, deps);

    expect(state.seedModalOpen).toBe(true);
    expect(state.seedDraft).toBe("test-seed");
    expect(render).toHaveBeenCalledOnce();
  });

  it("handleCloseSeedModal closes modal without saving", () => {
    const state = createGameState();
    state.seedModalOpen = true;
    state.replaySeed = "original";
    state.seedDraft = "modified";
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleCloseSeedModal(state, deps);

    expect(state.seedModalOpen).toBe(false);
    expect(state.replaySeed).toBe("original");
    expect(state.seedDraft).toBe("modified");
    expect(render).toHaveBeenCalledOnce();
  });

  it("handleSaveReplaySeed saves and closes modal", () => {
    const state = createGameState();
    state.seedModalOpen = true;
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleSaveReplaySeed(state, "  new-seed  ", deps);

    expect(state.replaySeed).toBe("new-seed");
    expect(state.seedDraft).toBe("new-seed");
    expect(state.seedModalOpen).toBe(false);
    expect(render).toHaveBeenCalledOnce();
  });

  it("handleToggleSound toggles sound enabled in localStorage", () => {
    localStorage.clear();
    localStorage.setItem("judokon.soundEnabled", "false");
    const setSoundEnabled = vi.fn();
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleToggleSound(setSoundEnabled, deps);

    expect(setSoundEnabled).toHaveBeenCalledWith(true);
    expect(localStorage.getItem("judokon.soundEnabled")).toBe("true");
    expect(render).toHaveBeenCalledOnce();
  });

  it("handleKeyboardMoveCursor updates cursor position", () => {
    const state = createGameState();
    state.setupStep = "mode";
    const render = vi.fn();
    const deps = { client: {}, render } as unknown as OrchestratorDeps;

    handleKeyboardMoveCursor(state, 1, deps);

    expect(state.setupCursor).toBe(1);
    expect(render).toHaveBeenCalledOnce();
  });
});
