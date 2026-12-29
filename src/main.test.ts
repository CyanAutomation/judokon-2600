import { afterEach, describe, expect, it, vi } from "vitest";
import type { Match, MatchResult } from "./game/game";
import type { Judoka } from "./api/types";
import { BudokonClient } from "./api/budokon";
import * as audio from "./audio";
import { chooseLength, clearAndExit, copyReplaySeed, MATCH_RESOLUTION_DELAY_MS, next, resolve, selectWeightForSeed, start, type OrchestratorDeps } from "./game/orchestrator";
import { handleClickEvent } from "./ui/eventHandlers";
import { renderApp } from "./ui/render";
import { createMockJudoka, createMockMatch, createMockMatchResult, createMockGameState, stubShowModal } from "./test/mocks";

describe("Main Module - Render Functions", () => {
  describe("Fighter card generation", () => {
    it("[REQ-UI-011] hides opponent stat values during selection and shows the resolved comparison", () => {
      const player = createMockJudoka("player", {
        stats: { power: 17, speed: 16, technique: 15, kumikata: 14, newaza: 13 }
      });
      const opponent = createMockJudoka("opponent", {
        firstname: "Rival",
        stats: { power: 3, speed: 91, technique: 92, kumikata: 93, newaza: 94 }
      });
      const match = createMockMatch({ player, opponent });
      const root = document.createElement("div");

      renderApp(root, createMockGameState({ match }));

      expect(root.querySelector(".fighter-card.opponent")).not.toBeNull();
      expect(Array.from(root.querySelectorAll(".fighter-card.opponent .fighter-stat-value"), value => value.textContent))
        .toEqual(["??", "??", "??", "??", "??"]);
      const intel = root.querySelector(".scout-report");
      expect(intel?.textContent).toContain("Ne-waza");
      for (const value of Object.values(opponent.stats)) {
        expect(intel?.textContent).not.toContain(String(value));
      }

      const result: MatchResult = {
        match: { ...match, phase: "awaitingNext" },
        outcome: "player",
        stat: "power",
        playerValue: player.stats.power,
        opponentValue: opponent.stats.power
      };
      renderApp(root, createMockGameState({ match: result.match, result }));

      const resultPanel = root.querySelector(".result-panel");
      expect(resultPanel).not.toBeNull();
      expect(resultPanel?.textContent).toContain("You scored 17 with Power; Rival Fighter scored 3.");
      expect(root.querySelector(".fighter-card.player .fighter-result")?.textContent).toContain("Power");
      expect(root.querySelector(".fighter-card.opponent .fighter-result")?.textContent).toContain("3");
    });

    it("[REQ-UI-011] identifies both judoka by name once the round has resolved", () => {
      const player = createMockJudoka("player", { firstname: "Aiko", surname: "Tanaka" });
      const opponent = createMockJudoka("opponent", { firstname: "Mina", surname: "Sato" });
      const match = createMockMatch({ player, opponent, phase: "awaitingNext" });
      const result = { ...createMockMatchResult(), match };
      const root = document.createElement("div");

      renderApp(root, createMockGameState({ match, result }));

      expect(root.querySelector('[aria-label="Your judoka details"]')?.textContent).toContain("Aiko Tanaka");
      expect(root.querySelector('[aria-label="Opponent details"]')?.textContent).toContain("Mina Sato");
    });

    it.each([
      { rarity: "Elite", expectedLabel: "Elite" },
      { rarity: undefined, expectedLabel: "Unclassified" }
    ])("renders $expectedLabel as the player's rarity", ({ rarity, expectedLabel }) => {
      const player = createMockJudoka("p1", { rarity });
      const state = createMockGameState({
        match: createMockMatch({ player })
      });
      const root = document.createElement("div");

      renderApp(root, state);

      const playerCard = root.querySelector('[aria-label="Your judoka details"]');
      const rarityBadge = playerCard?.querySelector(".rarity");
      expect(playerCard).not.toBeNull();
      expect(rarityBadge?.textContent).toBe(expectedLabel);
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Main Module - Match Initialization", () => {
  it.each([
    [3, 0],
    [5, 1],
    [10, 2]
  ])("chooses match length %i at index %i through the orchestrator", (target, expectedIndex) => {
    const state = createMockGameState({ target: 0, lengthIndex: -1 });
    const root = document.createElement("div");
    document.body.append(root);
    const render = vi.fn(() => renderApp(root, state));

    chooseLength(state, target, { client: new BudokonClient(), render });

    const selectedLength = root.querySelector<HTMLInputElement>(`[data-length="${target}"]`);

    expect(state).toMatchObject({ target, lengthIndex: expectedIndex });
    expect(render).toHaveBeenCalledOnce();
    expect(selectedLength?.checked).toBe(true);
    expect(document.activeElement).toBe(selectedLength);

    root.remove();
  });

  it("generates an active seed for an empty replay seed and uses it for the initial draw", async () => {
    const generatedSeed = "123e4567-e89b-42d3-a456-426614174000";
    const state = createMockGameState({ replaySeed: "" });
    const client = new BudokonClient();
    const drawBatch = vi.spyOn(client, "drawBatch").mockResolvedValue(
      Array.from({ length: 6 }, (_, index) => createMockJudoka(`judoka-${index}`))
    );
    const randomUUID = vi.spyOn(crypto, "randomUUID").mockReturnValue(generatedSeed);

    await start(state, { client, render: vi.fn() });

    expect(randomUUID).toHaveBeenCalledTimes(2);
    expect(state.activeSeed).toBe(generatedSeed);
    expect(state.matchId).not.toBe(generatedSeed);
    expect(drawBatch).toHaveBeenCalledWith(generatedSeed, 6, undefined, undefined);
  });

  it("uses the provided replay seed for the initial draw", async () => {
    const providedSeed = "custom-seed-123";
    const state = createMockGameState({ replaySeed: providedSeed });
    const client = new BudokonClient();
    const drawBatch = vi.spyOn(client, "drawBatch").mockResolvedValue(
      Array.from({ length: 6 }, (_, index) => createMockJudoka(`judoka-${index}`))
    );
    await start(state, { client, render: vi.fn() });

    expect(state.activeSeed).toBe(providedSeed);
    expect(drawBatch).toHaveBeenCalledWith(providedSeed, 6, undefined, undefined);
  });

  it("clears game state on start and installs the newly drawn match", async () => {
    const staleBuffer = [createMockJudoka("stale-buffer")];
    const drawn = Array.from({ length: 6 }, (_, index) => createMockJudoka(`new-judoka-${index}`));
    const state = createMockGameState({
      match: createMockMatch(),
      result: createMockMatchResult(),
      history: [{ outcome: "player", stat: "power", roundNumber: 1 }],
      pendingStat: "power",
      errorMessage: "Previous draw failed",
      drawBuffer: staleBuffer
    });
    const client = new class extends BudokonClient {
      override async drawBatch(): Promise<Judoka[]> {
        return drawn;
      }
    }();
    const render = vi.fn();

    await start(state, { client, render }, state.target, "new-seed");

    expect(state.match).toMatchObject({
      player: drawn[0],
      opponent: drawn[1],
      phase: "selecting",
      matchNumber: 1
    });
    expect(state.result).toBeNull();
    expect(state.history).toEqual([]);
    expect(state.pendingStat).toBeNull();
    expect(state.errorMessage).toBe("");
    expect(state.drawBuffer).toEqual(drawn.slice(2));
    expect(state.drawBuffer).not.toContain(staleBuffer[0]);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("[REQ-GAME-008] sends the selected weight class with the initial draw", async () => {
    const state = createMockGameState({
      division: "weight",
      weight: "-73",
      replaySeed: "weight-class-seed"
    });
    const client = new BudokonClient();
    const drawBatch = vi.spyOn(client, "drawBatch").mockResolvedValue(
      Array.from({ length: 6 }, (_, index) => createMockJudoka(`weight-judoka-${index}`))
    );

    await start(state, { client, render: vi.fn() });

    expect(state.activeWeight).toBe("-73");
    expect(drawBatch).toHaveBeenCalledWith("weight-class-seed", 6, "-73", undefined);
  });

  it("[REQ-GAME-009] selects the same weight class from the same replay seed", () => {
    const seed = "deterministic-seed";

    expect(selectWeightForSeed(seed)).toBe("-70");
    expect(Array.from({ length: 3 }, () => selectWeightForSeed(seed))).toEqual(["-70", "-70", "-70"]);
  });

  it.each([
    ["", "-48"], // zero hash selects the first supported weight
    ["boundary-2", "+100"], // final modulo bucket
    ["boundary-3", "-48"], // modulo rollover to the first bucket
    ["boundary-4", "-52"] // bucket immediately after rollover
  ])("[REQ-GAME-009] maps boundary seed %j to %s", (seed, expectedWeight) => {
    expect(selectWeightForSeed(seed)).toBe(expectedWeight);
  });
});

describe("Main Module - Draw Error Handling", () => {
  it("shows a reconnect message after a real network failure when offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const state = createMockGameState({ replaySeed: "offline-seed" });
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));

    await start(state, { client: new BudokonClient(fetcher), render: vi.fn() });

    expect(state.errorMessage).toBe("You're offline. Reconnect to start a match.");
  });

  it("explains that an offline draw needs a connection before the next round", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const match = createMockMatch({ phase: "awaitingNext" });
    const state = createMockGameState({ match, drawBuffer: [] });
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));

    await next(state, match, { client: new BudokonClient(fetcher), render: vi.fn() });

    expect(state.errorMessage).toBe("You're offline. Reconnect to continue the match.");
  });

  it("keeps non-connection failures distinct when the browser is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const state = createMockGameState({ replaySeed: "offline-timeout-seed" });
    const client = new class extends BudokonClient {
      override async drawBatch(): Promise<Judoka[]> {
        throw new Error("Budokon API request timed out. Check your connection and try again.");
      }
    }();

    await start(state, { client, render: vi.fn() });

    expect(state.errorMessage).toBe("Budokon API request timed out. Check your connection and try again.");
  });

  it.each([
    ["incompatible judoka", new Error("No compatible judoka found"), "No compatible judoka found. Choose Absolute or another division."],
    ["network failure", new Error("Network failed"), "Network failed. Check your connection and try again."],
    ["non-Error rejection", "string error", "Unable to draw judoka. Please try again."]
  ])("[REQ-UI-009] shows an actionable setup message after a %s", async (_scenario, failure, expectedMessage) => {
    const root = document.createElement("div");
    const state = createMockGameState({ replaySeed: "failed-draw-seed" });
    const client = new class extends BudokonClient {
      override async drawBatch(): Promise<Judoka[]> {
        throw failure;
      }
    }();
    const visibleMessages: string[] = [];
    const render = vi.fn(() => {
      renderApp(root, state);
      visibleMessages.push(root.querySelector<HTMLElement>(".intro-status")?.textContent?.trim() ?? "");
    });

    await start(state, { client, render });

    expect(state.errorMessage).toBe(expectedMessage);
    expect(state.busy).toBe(false);
    expect(state.match).toBeNull();
    expect(visibleMessages[0]).toContain("Putting your matchup together");
    expect(root.querySelector<HTMLElement>(".intro-status")?.textContent).toContain(expectedMessage);
  });
});

describe("Main Module - Match Resolution", () => {
  it.each([
    { name: "match is null", match: null, pendingStat: null },
    { name: "phase is not selecting", match: createMockMatch({ phase: "awaitingNext" }), pendingStat: null },
    { name: "a selection is already pending", match: createMockMatch(), pendingStat: "power" as const }
  ])("rejects resolution when $name without state changes or side effects", ({ match, pendingStat }) => {
    vi.useFakeTimers();
    const state = createMockGameState({ match, pendingStat });
    const stateBeforeResolution = structuredClone(state);
    const client = new BudokonClient();
    const drawBatch = vi.spyOn(client, "drawBatch");
    const render = vi.fn();
    const onMatchReady = vi.fn();
    const save = vi.spyOn(Storage.prototype, "setItem");
    const playOutcome = vi.spyOn(audio, "outcomeBeep");

    resolve(state, match as Match, "speed", { client, render, onMatchReady });

    expect(state).toEqual(stateBeforeResolution);
    expect(render).not.toHaveBeenCalled();
    expect(onMatchReady).not.toHaveBeenCalled();
    expect(drawBatch).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(playOutcome).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("resolves a selecting match after the configured delay", () => {
    vi.useFakeTimers();
    const match = createMockMatch({
      phase: "selecting",
      scores: { player: 1, opponent: 1 },
      player: createMockJudoka("player", {
        stats: { power: 9, speed: 5, technique: 6, kumikata: 7, newaza: 6 }
      }),
      opponent: createMockJudoka("opponent", {
        stats: { power: 4, speed: 5, technique: 6, kumikata: 7, newaza: 6 }
      })
    });
    const state = createMockGameState({ match, pendingStat: null });
    const render = vi.fn();
    const deps: OrchestratorDeps = { client: new BudokonClient(), render };
    const saveSpy = vi.spyOn(Storage.prototype, "setItem");

    resolve(state, match, "power", deps);

    expect(state.pendingStat).toBe("power");
    expect(state.result).toBeNull();
    expect(state.history).toEqual([]);
    expect(render).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS - 1);

    expect(state.pendingStat).toBe("power");
    expect(state.result).toBeNull();
    expect(state.history).toEqual([]);

    vi.advanceTimersByTime(1);

    expect(state.pendingStat).toBeNull();
    expect(state.result).toMatchObject({
      outcome: "player",
      stat: "power",
      playerValue: 9,
      opponentValue: 4
    });
    expect(state.match?.phase).toBe("awaitingNext");
    expect(state.match?.scores).toEqual({ player: 2, opponent: 1 });
    expect(state.history).toHaveLength(1);
    expect(state.history[0]).toEqual({
      outcome: "player", stat: "power", roundNumber: 1,
      playerValue: 9, opponentValue: 4, opponentName: "Test Fighter"
    });
    expect(saveSpy).toHaveBeenCalledOnce();
    expect(saveSpy).toHaveBeenCalledWith(
      "judokon.activeMatch.v1",
      expect.stringContaining('"stat":"power"')
    );
    expect(render).toHaveBeenCalledTimes(2);

    const secondMatch = createMockMatch({ matchNumber: 2 });
    state.match = secondMatch;

    resolve(state, secondMatch, "speed", deps);
    vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);

    expect(state.history).toHaveLength(2);
    expect(state.history[1]).toEqual({
      outcome: "draw", stat: "speed", roundNumber: 2,
      playerValue: 5, opponentValue: 5, opponentName: "Test Fighter"
    });
    expect(saveSpy).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(4);
  });
});

describe("Main Module - Replay Seed Copying", () => {
  it("handles clipboard API success", async () => {
    const state = createMockGameState({ activeSeed: "test-seed" });
    const writeText = vi.fn().mockResolvedValue(undefined);
    const render = vi.fn();
    const notify = vi.fn();
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText }
    });

    try {
      let copyOperation: Promise<void> | undefined;
      const copyButton = document.createElement("button");
      copyButton.id = "copy-seed";

      // Dispatch the event from the button so the delegated replay-copy handler runs.
      copyButton.addEventListener("click", event => {
        handleClickEvent(event, state, {
          start: vi.fn(),
          copyReplaySeed: () => {
            copyOperation = copyReplaySeed(state, {
              client: new BudokonClient(),
              render, notify
            });
            return copyOperation;
          },
          next: vi.fn(),
          resolve: vi.fn(),
          clearAndExit: vi.fn()
        });
      });
      copyButton.click();
      if (!copyOperation) throw new Error("copyOperation must be defined after click");
      await copyOperation;

      expect(writeText).toHaveBeenCalledOnce();
      expect(writeText).toHaveBeenCalledWith(state.activeSeed);
      expect(state.seedMessage).toBe("");
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "Replay seed copied." }));
      expect(render).not.toHaveBeenCalled();
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, "clipboard", originalClipboard);
      } else {
        delete (navigator as unknown as { clipboard?: Clipboard }).clipboard;
      }
    }
  });

  it("handles clipboard API failure", async () => {
    const state = createMockGameState({ activeSeed: "test-seed" });
    const clipboardError = new Error("Clipboard permission denied");
    const writeText = vi.fn().mockRejectedValue(clipboardError);
    const render = vi.fn();
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText }
    });

    try {
      let copyOperation: Promise<void> | undefined;
      const copyButton = document.createElement("button");
      copyButton.id = "copy-seed";
      copyButton.addEventListener("click", event => {
        handleClickEvent(event, state, {
          start: vi.fn(),
          copyReplaySeed: () => {
            copyOperation = copyReplaySeed(state, {
              client: new BudokonClient(),
              render
            });
            return copyOperation;
          },
          next: vi.fn(),
          resolve: vi.fn(),
          clearAndExit: vi.fn()
        });
      });

      copyButton.click();
      if (!copyOperation) throw new Error("copyOperation must be defined after click");

      await expect(copyOperation).resolves.toBeUndefined();
      expect(writeText).toHaveBeenCalledOnce();
      expect(writeText).toHaveBeenCalledWith("test-seed");
      expect(state.seedMessage).toBe('Could not copy the replay seed "test-seed". Copy manually.');
      expect(render).toHaveBeenCalledOnce();
    } finally {
      if (originalClipboard) {
        Object.defineProperty(navigator, "clipboard", originalClipboard);
      } else {
        delete (navigator as unknown as { clipboard?: Clipboard }).clipboard;
      }
    }
  });
});

describe("Render function composition", () => {
  it("[REQ-KEYBOARD-008] shows the active round prompt and its keyboard actions", () => {
    const state = createMockGameState({
      match: createMockMatch({ phase: "selecting" })
    });
    const root = document.createElement("div");

    renderApp(root, state);

    const status = root.querySelector<HTMLElement>("main #status");
    const footerHint = root.querySelector<HTMLElement>("footer .footer-hint");

    expect(status?.textContent).toContain("Pick one of your stats.");
    expect(footerHint?.textContent).toContain("1–5");
    expect(footerHint?.textContent).toContain("Pick a stat");
    expect(footerHint?.textContent).toContain("Esc / Q");
  });

  it.each([
    {
      phase: "intro",
      state: createMockGameState({ match: null }),
      actions: ["Choose a length", "Start"]
    },
    {
      phase: "selecting",
      state: createMockGameState({ match: createMockMatch({ phase: "selecting" }) }),
      actions: ["Pick a stat", "Quit match"]
    },
    {
      phase: "post-round",
      state: createMockGameState({ match: createMockMatch({ phase: "awaitingNext" }) }),
      actions: ["Next round", "Quit match"]
    },
    {
      phase: "match-over",
      state: createMockGameState({ match: createMockMatch({ phase: "matchOver", winner: "player" }) }),
      actions: ["Replay match", "Change settings"]
    }
  ])("renders the $phase keyboard actions in the footer", ({ state, actions }) => {
    const root = document.createElement("div");

    renderApp(root, state);

    const footer = root.querySelector("footer");
    expect(footer).not.toBeNull();
    for (const action of actions) expect(footer?.textContent).toContain(action);
  });

  it("exposes labeled setup utilities and a modal replay-seed dialog", () => {
    const root = document.createElement("div");

    const restoreShowModal = stubShowModal();
    try {
      renderApp(root, createMockGameState({ match: null, seedModalOpen: true }));

      const settings = root.querySelector<HTMLElement>('[role="group"][aria-label="Game settings"]');
      const seedButton = settings?.querySelector<HTMLButtonElement>("#seed-button");
      const soundButton = settings?.querySelector<HTMLButtonElement>("#sound-enabled");
      const dialog = root.querySelector<HTMLDialogElement>("dialog[open]");

      expect(seedButton?.textContent).toContain("Replay seed");
      expect(soundButton?.textContent).toContain("Sound:");
      expect(soundButton?.getAttribute("aria-pressed")).toMatch(/^(true|false)$/);
      expect(dialog?.getAttribute("aria-labelledby")).toBe("seed-dialog-title");
      expect(dialog?.querySelector("#seed-dialog-title")?.textContent).toBe("Set a replay seed");
      expect(dialog?.getAttribute("role")).toBeNull();
      expect(dialog?.hasAttribute("aria-modal")).toBe(false);
      expect(root.querySelector("footer")?.contains(dialog ?? null)).toBe(false);
    } finally {
      restoreShowModal();
    }
  });

  it("[REQ-UI-001] renders setup choices when no match is active", () => {
    const root = document.createElement("div");
    renderApp(root, createMockGameState({ match: null, setupStep: "mode" }));

    expect(root.querySelector("#intro-title")).not.toBeNull();
    expect(root.querySelector("fieldset legend")?.textContent).toBe("Choose game mode");
    expect(root.querySelector('[aria-label="Stat selection"]')).toBeNull();
    expect(root.querySelector("#next")).toBeNull();
  });

  it("[REQ-UI-001] renders match controls when a match is active", () => {
    const root = document.createElement("div");
    renderApp(root, createMockGameState({ match: createMockMatch() }));

    expect(root.querySelector('[aria-label^="Match score:"]')).not.toBeNull();
    expect(root.querySelector('[aria-label="Stat selection"]')).not.toBeNull();
    expect(root.querySelector("#intro-title")).toBeNull();
    expect(root.querySelector("#mode-classic")).toBeNull();
    expect(root.querySelector("#division-absolute")).toBeNull();
  });

  it("[REQ-UI-002] exposes the current score and target in the match scoreboard", () => {
    const root = document.createElement("div");
    const match = createMockMatch({ scores: { player: 2, opponent: 1 }, target: 3 });
    renderApp(root, createMockGameState({ match }));

    expect(root.querySelector('[aria-label="Match score: You 2, opponent 1. First to 3 points."]')).not.toBeNull();
  });

  it("[REQ-UI-003] reveals the selected stat and both values in the resolved round result", () => {
    const root = document.createElement("div");
    const match = createMockMatch({ phase: "awaitingNext" });
    const result = { ...createMockMatchResult(), match };
    renderApp(root, createMockGameState({ match, result }));

    const panel = root.querySelector('[aria-label="Round result"]');
    expect(panel?.textContent).toContain("You scored 8 with Power; Test Fighter scored 5.");
  });

  it("[REQ-UI-004] shows the opponent's strongest stat in the scout report before resolution", () => {
    const root = document.createElement("div");
    const opponent = createMockJudoka("opponent", {
      stats: { power: 1, speed: 2, technique: 10, kumikata: 3, newaza: 4 }
    });
    const match = createMockMatch({ opponent });
    renderApp(root, createMockGameState({ match, result: null }));

    const report = root.querySelector('[aria-label="Opponent intel"]');
    expect(report?.tagName).toBe("ASIDE");
    expect(report?.getAttribute("aria-label")).toBe("Opponent intel");
    expect(report?.textContent).toContain("Technique");
    expect(report?.textContent).not.toContain("10");
    expect(report?.querySelector("details.scout-tip")?.hasAttribute("open")).toBe(false);
  });

  it("[REQ-CHAMPION-005] shows run progress for Champion matches", () => {
    const root = document.createElement("div");
    const match = createMockMatch({ mode: "champion", matchNumber: 5 });
    const history = [
      { outcome: "player", stat: "power", roundNumber: 1 },
      { outcome: "opponent", stat: "technique", roundNumber: 2 },
      { outcome: "player", stat: "newaza", roundNumber: 3 }
    ] as const;
    renderApp(root, createMockGameState({ match, history: [...history] }));

    const progress = root.querySelector('[aria-label="Champion round progress"]');
    expect(progress?.textContent).toContain("1 round");
    expect(progress?.textContent).toContain("2–1–0");
    expect(progress?.tagName).toBe("DETAILS");
    expect((progress as HTMLDetailsElement | null)?.open).toBe(false);
    expect(progress?.textContent).toContain("5");
  });

  it("[REQ-CHAMPION-005] omits Champion run progress for Classic matches", () => {
    const root = document.createElement("div");
    renderApp(root, createMockGameState({ match: createMockMatch({ mode: "classic" }) }));

    expect(root.querySelector('[aria-label="Champion round progress"]')).toBeNull();
  });
});

describe("History strip rendering", () => {
  it("[REQ-UI-006] omits the round-history region until a round has resolved", () => {
    const root = document.createElement("div");
    renderApp(root, createMockGameState({ match: createMockMatch(), history: [] }));

    expect(root.querySelector('[aria-label="Round history"]')).toBeNull();
    expect(root.querySelector('[aria-label^="Match score:"]')).not.toBeNull();
  });

  it("displays all history entries with their outcome labels", () => {
    const state = createMockGameState({
      match: createMockMatch(),
      history: [
        { outcome: "player", stat: "power", roundNumber: 1, playerValue: 8, opponentValue: 6, opponentName: "Rival One" },
        { outcome: "opponent", stat: "technique", roundNumber: 2, playerValue: 5, opponentValue: 9, opponentName: "Rival Two" },
        { outcome: "draw", stat: "speed", roundNumber: 3, playerValue: 7, opponentValue: 7, opponentName: "Rival Three" }
      ]
    });
    const root = document.createElement("div");

    renderApp(root, state);

    const history = root.querySelector('[aria-label="Round history"]');
    const entries = history?.querySelectorAll("li");

    expect(history).not.toBeNull();
    expect(entries).toHaveLength(3);
    expect(entries?.[0]?.textContent).toContain("R1 · PowerRival OneYou 8 · Opponent 6WIN");
    expect(entries?.[1]?.textContent).toContain("R2 · TechniqueRival TwoYou 5 · Opponent 9LOSS");
    expect(entries?.[2]?.textContent).toContain("R3 · SpeedRival ThreeYou 7 · Opponent 7DRAW");
  });
});

describe("Main Module - Event Handler Integration", () => {
  it("[REQ-GAME-017] replay starts a fresh match with the active seed", async () => {
    const preferenceKeys = [
      "judokon.divisionMode",
      "judokon.gameMode",
      "judokon.weightClass"
    ];
    const previousPreferences = new Map(preferenceKeys.map((key) => [key, localStorage.getItem(key)]));
    const previousSavedMatch = sessionStorage.getItem("judokon.activeMatch.v1");
    const completedMatch = createMockMatch({
      phase: "matchOver",
      winner: "player",
      scores: { player: 3, opponent: 0 }
    });
    const state = createMockGameState({
      match: completedMatch,
      result: { ...createMockMatchResult(), match: completedMatch },
      activeSeed: "completed-match-seed"
    });
    const root = document.createElement("div");
    const requestedSeeds: string[] = [];
    const client = new class extends BudokonClient {
      override async drawBatch(seed: string, count: number): Promise<Judoka[]> {
        requestedSeeds.push(seed);
        return Array.from({ length: count }, (_, index) => createMockJudoka(`replay-${index}`));
      }
    }();
    const render = () => renderApp(root, state);
    const deps: OrchestratorDeps = { client, render };
    let startOperation: Promise<void> | undefined;

    try {
      root.addEventListener("click", (event) => handleClickEvent(event, state, {
        start: (seed) => { startOperation = start(state, deps, state.target, seed); },
        copyReplaySeed: async () => undefined,
        next: async () => undefined,
        resolve: vi.fn(),
        clearAndExit: vi.fn()
      }));
      render();

      const replayButton = root.querySelector<HTMLButtonElement>("#replay");
      if (!replayButton) throw new Error("Replay button must render for a completed match");
      replayButton.click();

      const operation = startOperation;
      if (!operation) throw new Error("Replay click must start a new match");
      await operation;

      expect(requestedSeeds).toEqual(["completed-match-seed"]);
      expect(state).toMatchObject({
        activeSeed: "completed-match-seed",
        busy: false,
        match: { phase: "selecting", matchNumber: 1, target: 3 }
      });
      expect(root.querySelector('[aria-label="Stat selection"]')).not.toBeNull();
      expect(root.querySelector("#replay")).toBeNull();
    } finally {
      for (const [key, value] of previousPreferences) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      if (previousSavedMatch === null) sessionStorage.removeItem("judokon.activeMatch.v1");
      else sessionStorage.setItem("judokon.activeMatch.v1", previousSavedMatch);
    }
  });

  it("[REQ-GAME-007] quitting clears the active run, removes its saved state, and returns to setup", () => {
    const state = createMockGameState({
      match: createMockMatch(),
      result: createMockMatchResult(),
      tacticalAssessment: { overReliance: true },
      pendingStat: "power",
      busy: true,
      errorMessage: "Draw failed",
      history: [{ outcome: "player", stat: "power", roundNumber: 1 }],
      drawBuffer: [createMockJudoka("buffered")],
      setupStep: "weight"
    });
    const render = vi.fn();
    const root = document.createElement("div");
    const quitButton = document.createElement("button");
    quitButton.id = "quit";
    root.append(quitButton);
    sessionStorage.setItem("judokon.activeMatch.v1", "saved-run");

    const deps = { client: new BudokonClient(), render };
    const handlers = {
      start: vi.fn(),
      copyReplaySeed: async () => undefined,
      next: async () => undefined,
      resolve: vi.fn(),
      clearAndExit: () => clearAndExit(state, deps)
    };
    root.addEventListener("click", event => handleClickEvent(event, state, handlers));
    quitButton.click();

    expect(state).toMatchObject({
      match: null,
      result: null,
      tacticalAssessment: null,
      pendingStat: null,
      busy: false,
      errorMessage: "",
      history: [],
      drawBuffer: [],
      setupStep: "mode"
    });
    expect(sessionStorage.getItem("judokon.activeMatch.v1")).toBeNull();
    expect(render).toHaveBeenCalledOnce();
  });
});

it("replays a deterministic buffer from the beginning after the prior buffer is exhausted", async () => {
  const fetcher = vi.fn((_url: string, init?: RequestInit) => {
    const { count, seed } = JSON.parse(init?.body as string) as { count: number; seed: string };
    const drawn = Array.from({ length: count }, (_, index) => createMockJudoka(`${seed}-judoka-${index}`));
    return Promise.resolve(new Response(JSON.stringify({ judoka: drawn }), { status: 200 }));
  }) as unknown as typeof fetch;
  const match = createMockMatch({ matchNumber: 3, mode: "classic", phase: "awaitingNext" });
  const state = createMockGameState({ activeSeed: "replay-seed", drawBuffer: [], match });
  const deps: OrchestratorDeps = { client: new BudokonClient(fetcher), render: vi.fn() };

  await next(state, match, deps);
  expect([state.match?.player.id, state.match?.opponent.id]).toEqual([
    "replay-seed:buffer:4-judoka-0",
    "replay-seed:buffer:4-judoka-1"
  ]);

  state.drawBuffer.splice(0);
  await next(state, match, deps);

  expect([state.match?.player.id, state.match?.opponent.id]).toEqual([
    "replay-seed:buffer:4-judoka-0",
    "replay-seed:buffer:4-judoka-1"
  ]);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("advances, consumes the fetched buffer, and saves once when next is called concurrently", async () => {
  let resolveDraw!: (fighters: Judoka[]) => void;
  const drawPromise = new Promise<Judoka[]>((resolve) => {
    resolveDraw = resolve;
  });
  const client = new class extends BudokonClient {
    override drawBatch(): Promise<Judoka[]> {
      return drawPromise;
    }
  }();
  const match = createMockMatch({ matchNumber: 2, mode: "classic", phase: "awaitingNext" });
  const state = createMockGameState({ activeSeed: "concurrent", drawBuffer: [], match });
  const deps: OrchestratorDeps = { client, render: vi.fn() };
  const saveSpy = vi.spyOn(Storage.prototype, "setItem");

  const first = next(state, match, deps);
  const second = next(state, match, deps);
  resolveDraw(Array.from({ length: 6 }, (_, index) => createMockJudoka(`buffer-${index}`)));
  await Promise.all([first, second]);

  expect(state.match?.matchNumber).toBe(3);
  expect([state.match?.player.id, state.match?.opponent.id]).toEqual(["buffer-0", "buffer-1"]);
  expect(state.drawBuffer.map(({ id }) => id)).toEqual(["buffer-2", "buffer-3", "buffer-4", "buffer-5"]);
  expect(saveSpy).toHaveBeenCalledTimes(1);
  const [storageKey, serializedState] = saveSpy.mock.calls[0]!;
  expect(storageKey).toBe("judokon.activeMatch.v1");
  expect(JSON.parse(serializedState)).toMatchObject({
    match: {
      mode: "classic",
      matchNumber: 3,
      player: { id: "buffer-0" },
      opponent: { id: "buffer-1" }
    },
    drawBuffer: [
      { id: "buffer-2" },
      { id: "buffer-3" },
      { id: "buffer-4" },
      { id: "buffer-5" }
    ]
  });
});

it("[REQ-GAME-013] starts a match from setup and resolves the first round", async () => {
  vi.useFakeTimers();

  const state = createMockGameState({ target: 5, lengthIndex: 1, mode: "classic" });
  const root = document.createElement("div");
  const player = createMockJudoka("integration-player", {
    firstname: "Player",
    stats: { power: 8, speed: 5, technique: 6, kumikata: 7, newaza: 6 }
  });
  const opponent = createMockJudoka("integration-opponent", {
    firstname: "Opponent",
    stats: { power: 5, speed: 6, technique: 7, kumikata: 8, newaza: 9 }
  });
  const client = new class extends BudokonClient {
    override async drawBatch(_seed: string, count: number): Promise<Judoka[]> {
      const buffer = Array.from({ length: Math.max(0, count - 2) }, (_, index) =>
        createMockJudoka(`integration-buffer-${index}`)
      );
      return [player, opponent, ...buffer].slice(0, count);
    }
  }();
  const render = () => renderApp(root, state);
  const deps: OrchestratorDeps = { client, render };
  let startOperation: Promise<void> | undefined;

  root.addEventListener("click", event => {
    handleClickEvent(event, state, {
      start: () => {
        startOperation = start(state, deps, undefined, "test-seed");
      },
      resolve: stat => {
        if (!state.match) throw new Error("Match must exist before resolving");
        resolve(state, state.match, stat, deps);
      },
      copyReplaySeed: async () => undefined,
      next: async () => undefined,
      clearAndExit: () => undefined
    });
  });

  render();
  const startButton = root.querySelector<HTMLButtonElement>("#start");
  if (!startButton) throw new Error("Start button must render before it can be clicked");
  startButton.click();
  expect(startOperation).toBeDefined();
  await startOperation;

  expect(state.match).toMatchObject({
    target: 5,
    phase: "selecting",
    player,
    opponent
  });

  const powerButton = root.querySelector<HTMLButtonElement>('[data-stat="power"]');
  if (!powerButton) throw new Error("Power stat button must render before it can be clicked");
  powerButton.click();
  expect(state.pendingStat).toBe("power");

  vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);

  expect(state.result?.outcome).toBe("player");
  expect(state.match?.scores).toEqual({ player: 1, opponent: 0 });
  expect(state.history).toEqual([{
    outcome: "player", stat: "power", roundNumber: 1,
    playerValue: 8, opponentValue: 5, opponentName: "Opponent Fighter"
  }]);
  expect(state.match?.phase).toBe("awaitingNext");
  expect(root.querySelector(".result-panel")).not.toBeNull();
  expect(root.querySelector<HTMLButtonElement>("#next")).not.toBeNull();
});

it("handles multiple replays with different seeds", async () => {
  vi.useFakeTimers();

  let finishSecondDraw: (() => void) | undefined;
  const drawSeeds: string[] = [];
  const client = new class extends BudokonClient {
    override async drawBatch(seed: string, count: number): Promise<Judoka[]> {
      drawSeeds.push(seed);
      const drawn = Array.from({ length: count }, (_, index) =>
        createMockJudoka(`${seed}-judoka-${index}`)
      );

      if (seed === "seed-2") {
        await new Promise<void>(resolveDraw => {
          finishSecondDraw = resolveDraw;
        });
      }

      return drawn;
    }
  }();
  const state = createMockGameState();
  const deps: OrchestratorDeps = { client, render: vi.fn() };

  await start(state, deps, state.target, "seed-1");
  expect(drawSeeds).toEqual(["seed-1"]);
  expect(state.activeSeed).toBe("seed-1");

  resolve(state, state.match!, "power", deps);
  vi.advanceTimersByTime(MATCH_RESOLUTION_DELAY_MS);
  expect(state.result).not.toBeNull();
  expect(state.history).toHaveLength(1);

  const secondStart = start(state, deps, state.target, "seed-2");

  expect(drawSeeds).toEqual(["seed-1", "seed-2"]);
  expect(state.activeSeed).toBe("seed-2");
  expect(state.result).toBeNull();
  expect(state.history).toEqual([]);

  finishSecondDraw?.();
  await secondStart;
  expect(state.match?.player.id).toBe("seed-2-judoka-0");
  expect(state.match?.opponent.id).toBe("seed-2-judoka-1");
});
