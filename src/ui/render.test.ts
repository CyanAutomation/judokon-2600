import { describe, expect, it, vi } from "vitest";
import { createMockGameState, createMockMatch, createMockMatchResult } from "../test/mocks";
import { renderApp } from "./render";

describe("renderApp", () => {
  it("opens the native progression reset dialog and returns its close event", () => {
    const prototype = HTMLDialogElement.prototype;
    const original = Object.getOwnPropertyDescriptor(prototype, "showModal");
    const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    Object.defineProperty(prototype, "showModal", { configurable: true, value: showModal });

    try {
      const root = document.createElement("div");
      const state = createMockGameState({ match: null, resetProgressionOpen: true });
      const onClose = vi.fn();
      renderApp(root, state, undefined, onClose);

      const dialog = root.querySelector<HTMLDialogElement>("#reset-progression-dialog");
      expect(dialog?.getAttribute("aria-labelledby")).toBe("reset-progression-title");
      expect(showModal).toHaveBeenCalledOnce();
      dialog?.dispatchEvent(new Event("close"));
      expect(onClose).toHaveBeenCalledOnce();
    } finally {
      if (original) Object.defineProperty(prototype, "showModal", original);
      else Reflect.deleteProperty(prototype, "showModal");
    }
  });

  it("opens a native seed dialog and synchronizes its close event", () => {
    const prototype = HTMLDialogElement.prototype;
    const original = Object.getOwnPropertyDescriptor(prototype, "showModal");
    const showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    });
    Object.defineProperty(prototype, "showModal", { configurable: true, value: showModal });

    try {
      const root = document.createElement("div");
      const state = createMockGameState({ match: null, seedModalOpen: true });
      const onSeedDialogClose = vi.fn();

      renderApp(root, state, onSeedDialogClose);

      const dialog = root.querySelector<HTMLDialogElement>("#seed-dialog");
      expect(dialog?.tagName).toBe("DIALOG");
      expect(showModal).toHaveBeenCalledOnce();
      expect(onSeedDialogClose).not.toHaveBeenCalled();

      dialog!.returnValue = "save";
      dialog?.dispatchEvent(new Event("close"));
      expect(onSeedDialogClose).toHaveBeenCalledWith("save");
      expect(dialog?.returnValue).toBe("");
    } finally {
      if (original) Object.defineProperty(prototype, "showModal", original);
      else Reflect.deleteProperty(prototype, "showModal");
    }
  });

  it("[REQ-UI-008] shows the selected setup choices and target in the header", () => {
    const root = document.createElement("div");
    const state = createMockGameState({
      match: null,
      mode: "champion",
      division: "weight",
      weight: "-73",
      target: 5
    });

    renderApp(root, state);

    expect(root.querySelector("header p")?.textContent).toBe("Champion · -73 kg division · First to 5");
  });

  it("[REQ-UI-008] keeps static round context in the header without repeating the scoreboard", () => {
    const root = document.createElement("div");
    const state = createMockGameState({
      mode: "champion",
      match: createMockMatch({
        mode: "champion",
        matchNumber: 4,
        scores: { player: 2, opponent: 1 },
        target: 5
      })
    });

    renderApp(root, state);

    expect(root.querySelector(".header-context-wide")?.textContent)
      .toBe("Round 4 · Champion · Absolute");
    expect(root.querySelector(".header-context-compact")?.textContent)
      .toBe("Round 4 · Champion · Absolute");
    expect(root.querySelector(".scoreboard")?.textContent).toContain("2");
    expect(root.querySelector(".scoreboard")?.textContent).toContain("1");
  });

  it("[REQ-UI-009] shows draw progress on the setup screen", () => {
    const root = document.createElement("div");
    const state = createMockGameState({ match: null, busy: true });

    renderApp(root, state);

    expect(root.querySelector(".intro-status")?.textContent).toContain("Putting your matchup together");
    expect(root.querySelector('[aria-live="polite"]')).toBeNull();
  });

  it("[REQ-UI-009] shows a setup draw error as text", () => {
    const root = document.createElement("div");
    const message = '<img src="x" onerror="alert(1)">';
    const state = createMockGameState({ match: null, errorMessage: message });

    renderApp(root, state);

    const status = root.querySelector<HTMLElement>(".intro-status");
    expect(status?.textContent).toContain(message);
    expect(status?.querySelector("img")).toBeNull();
  });

  it("[REQ-UI-009] shows an active-match error as text", () => {
    const root = document.createElement("div");
    const message = '<img src="x" onerror="alert(1)">';
    const state = createMockGameState({
      match: createMockMatch(),
      errorMessage: message
    });

    renderApp(root, state);

    const status = root.querySelector<HTMLElement>("#status");
    expect(status?.textContent).toContain(message);
    expect(status?.querySelector("img")).toBeNull();
    expect(status?.hasAttribute("aria-live")).toBe(false);
  });

  it("provides a level-one heading while a match is active", () => {
    const root = document.createElement("div");
    const state = createMockGameState({ match: createMockMatch({ matchNumber: 4 }) });

    renderApp(root, state);

    expect(root.querySelector("#game-title")?.tagName).toBe("H1");
    expect(root.querySelector("#game-title")?.textContent).toBe("Round 4 match");
  });

  it("marks the active game and match actions as the gameplay shortcut scope", () => {
    const root = document.createElement("div");
    renderApp(root, createMockGameState({ match: createMockMatch({ phase: "awaitingNext" }) }));

    expect(root.querySelector("#game")?.getAttribute("data-keyboard-shortcut-scope")).toBe("gameplay");
    expect(root.querySelector("#next")?.closest("[data-keyboard-shortcut-scope='gameplay']")).not.toBeNull();
    expect(root.querySelector("#next")?.tagName).toBe("BUTTON");
    expect(root.querySelector("#next")?.textContent).toContain("Next round");
  });

  it("opens judoka details by default on desktop and preserves the player's choice on rerender", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    try {
      const root = document.createElement("div");
      const state = createMockGameState({ match: createMockMatch() });

      renderApp(root, state);
      const details = root.querySelector<HTMLDetailsElement>("details.match-details");
      expect(details?.open).toBe(true);

      details!.open = false;
      renderApp(root, state);
      expect(root.querySelector<HTMLDetailsElement>("details.match-details")?.open).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("[REQ-AUDIO-016] keeps the sound toggle available during an active match", () => {
    localStorage.setItem("judokon.soundEnabled", "false");
    const root = document.createElement("div");
    renderApp(root, createMockGameState({ match: createMockMatch() }));
    const sound = root.querySelector<HTMLButtonElement>("#sound-enabled");

    expect(sound?.textContent).toContain("Sound: Off");
    expect(sound?.getAttribute("aria-pressed")).toBe("false");
    expect(root.querySelector(".footer-settings")).toBeNull();
    expect(root.querySelector(".game-actions #sound-enabled")).toBe(sound);
    expect(root.querySelector("main.match-main")).not.toBeNull();
    expect(root.querySelector(".match-footer #sound-enabled")).toBeNull();
  });

  it("keeps repeated idle selection status visible without replacing the persistent live region", () => {
    const root = document.createElement("div");
    const state = createMockGameState({ match: createMockMatch({ phase: "selecting" }) });

    renderApp(root, state);

    expect(root.querySelector("#status")?.classList.contains("visually-hidden")).toBe(true);
    expect(root.querySelector("#status")?.textContent).toContain("Pick one of your stats.");
    expect(root.querySelector("#status")?.hasAttribute("aria-live")).toBe(false);
    expect(root.querySelector("#decision-heading")?.textContent).toBe("Choose a stat");
  });

  it("shows optional tactical service failures without hiding the completed match summary", () => {
    const root = document.createElement("div");
    const state = createMockGameState({
      match: createMockMatch({ phase: "matchOver", winner: "player", scores: { player: 3, opponent: 1 } }),
      result: { ...createMockMatchResult(), match: createMockMatch({ phase: "matchOver", winner: "player", scores: { player: 3, opponent: 1 } }) },
      tacticalIssue: "Optional Dojo notes are unavailable. Your match summary is still available."
    });

    renderApp(root, state);

    expect(root.querySelector("#status")?.textContent).not.toContain("unavailable");
    expect(root.querySelector(".match-breakdown .tactical-issue")?.textContent).toContain("Optional Dojo notes are unavailable.");
    expect(root.querySelector('[aria-label="Match summary"]')).not.toBeNull();
  });

  it("[REQ-UI-033] renders accessible A2UI note cards from locally supplied note data", () => {
    const root = document.createElement("div");
    const match = createMockMatch({ phase: "matchOver", winner: "player", scores: { player: 2, opponent: 1 } });
    const state = createMockGameState({
      match,
      result: { ...createMockMatchResult(), match },
      tacticalAssessment: { adaptation: true },
      history: [
        { stat: "power", outcome: "opponent", roundNumber: 1 },
        { stat: "technique", outcome: "player", roundNumber: 2 },
      ],
    });

    renderApp(root, state);

    const notes = root.querySelector('[aria-label="Dojo notes"]');
    const card = notes?.querySelector<HTMLElement>("article.ui-card");
    expect(notes?.querySelector("h2")?.textContent).toBe("Dojo notes");
    expect(card?.getAttribute("aria-labelledby")).toBe("dojo-note-title-0");
    expect(card?.querySelector(".ui-text--caption")?.textContent).toBe("Adjust after a loss");
    expect(card?.textContent).toContain("After a loss, you switched stats on 1 of 1 pick.");
    expect(notes?.querySelector<HTMLElement>(".dojo-notes-fallback")?.hidden).toBe(true);
    expect(root.querySelector('[aria-label="Match summary"]')).not.toBeNull();
  });
});

it("keeps Game settings open across seed dialog renders so focus can return", () => {
  const prototype = HTMLDialogElement.prototype;
  const original = Object.getOwnPropertyDescriptor(prototype, "showModal");
  Object.defineProperty(prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) { this.setAttribute("open", ""); }
  });
  const root = document.createElement("div");
  try {
    const state = createMockGameState({ match: null, seedModalOpen: false });
    renderApp(root, state);
    root.querySelector<HTMLDetailsElement>(".footer-settings")!.open = true;
    state.seedModalOpen = true;
    renderApp(root, state);
    expect(root.querySelector<HTMLDetailsElement>(".footer-settings")!.open).toBe(true);
    state.seedModalOpen = false;
    renderApp(root, state);
    expect(root.querySelector<HTMLDetailsElement>(".footer-settings")!.open).toBe(true);
  } finally {
    if (original) Object.defineProperty(prototype, "showModal", original);
    else Reflect.deleteProperty(prototype, "showModal");
  }
});
