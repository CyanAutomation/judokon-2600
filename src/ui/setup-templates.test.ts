import { describe, expect, it } from "vitest";
import type { GameState } from "../state";
import { createEmptyPlayerProfile } from "../game/progression";
import { advanced, intro } from "./setup-templates";

function state(overrides: Partial<GameState> = {}): GameState {
  return {
    match: null,
    result: null,
    tacticalAssessment: null,
    pendingStat: null,
    activeSeed: "",
    activeWeight: undefined,
    drawBuffer: [],
    target: 3,
    lengthIndex: 0,
    busy: false,
    errorMessage: "",
    history: [],
    matchId: null,
    profileEpoch: null,
    playerProfile: createEmptyPlayerProfile(),
    progressionStatus: "available",
    matchProgression: null,
    division: "absolute",
    mode: "classic",
    weight: "random",
    replaySeed: "",
    seedMessage: "",
    ...overrides,
  };
}

describe("setup templates", () => {
  it("[REQ-UI-014] announces the current step and total steps on each setup path", () => {
    const scenarios = [
      { setupStep: "mode" as const, division: "absolute" as const, step: 1, total: 3 },
      { setupStep: "division" as const, division: "absolute" as const, step: 2, total: 3 },
      { setupStep: "length" as const, division: "absolute" as const, step: 3, total: 3 },
      { setupStep: "mode" as const, division: "weight" as const, step: 1, total: 4 },
      { setupStep: "division" as const, division: "weight" as const, step: 2, total: 4 },
      { setupStep: "weight" as const, division: "weight" as const, step: 3, total: 4 },
      { setupStep: "length" as const, division: "weight" as const, step: 4, total: 4 },
    ];

    for (const scenario of scenarios) {
      const root = document.createElement("div");
      root.innerHTML = intro(state(scenario));
      const progress = root.querySelector<HTMLElement>('[role="progressbar"][aria-label="Match setup progress"]');

      expect(progress?.getAttribute("aria-valuemin")).toBe("1");
      expect(progress?.getAttribute("aria-valuenow")).toBe(String(scenario.step));
      expect(progress?.getAttribute("aria-valuemax")).toBe(String(scenario.total));
      expect(progress?.getAttribute("aria-valuetext")).toBe(`Step ${scenario.step} of ${scenario.total}`);
    }
  });

  it("provides a page heading and visible setup status without a rerendered live region", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state());

    expect(root.querySelectorAll("h1")).toHaveLength(1);
    expect(root.querySelector("h1")?.textContent?.trim()).not.toBe("");
    expect(root.querySelector(".intro-status")).not.toBeNull();
    expect(root.querySelector('[aria-live="polite"]')).toBeNull();
  });

  it("[REQ-UI-027] keeps the hero headline as continuous text for natural wrapping", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state());
    const heading = root.querySelector("#intro-title");

    expect(heading?.textContent?.replace(/\s+/g, " ").trim()).toBe("Step into the judoka circuit.");
    expect(heading?.querySelector("br")).toBeNull();
  });

  it("makes Play now the primary action and describes the current matchup", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state({ mode: "champion", division: "weight", weight: "-81" }));
    const play = root.querySelector<HTMLButtonElement>("#quick-start");
    expect(play?.textContent).toBe("Play now");
    expect(play?.classList.contains("control--primary")).toBe(true);
    const summary = root.querySelector("#" + play?.getAttribute("aria-describedby"));
    expect(summary?.textContent).toContain("Champion · -81 kg · First to 3");
    expect(root.querySelector("#continue-setup")?.textContent).toContain("Customise match");
    expect(root.querySelector(".menu-help__touch")?.textContent).toContain("Use Customise match");
  });

  it("[REQ-UI-034] starts with game mode, explicit Continue, and Quick start", () => {
    const current = state();
    const markup = intro(current);

    expect(markup).toContain("Choose game mode");
    expect(markup).toContain("Classic Battle");
    expect(markup).toContain("Champion");
    expect(markup).toContain('id="continue-setup"');
    expect(markup).toContain('aria-label="Setup actions"');
    expect(markup).not.toContain("Weight class");
    expect(markup).not.toContain('id="start"');
  });

  it("[REQ-UI-025] offers Quick start from the first setup step without removing the four-step choices", () => {
    const current = state({ setupStep: "mode", mode: "champion" });
    const markup = intro(current);

    expect(markup).toContain('id="quick-start"');
    expect(markup).toContain("Keep your judoka and face a rotating line-up of opponents.");
    expect(markup).toContain('data-setup-step="mode"');
    expect(markup).toContain('data-intro-mode="classic"');
    expect(markup).toContain('data-intro-mode="champion"');
  });

  it("[REQ-UI-014] exposes the active setup choices as a native fieldset radio group", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state({ setupStep: "mode" }));

    const panel = root.querySelector(".intro-mode-panel");
    const fieldset = panel?.querySelector("fieldset");
    const choices = panel?.querySelectorAll<HTMLInputElement>('input[type="radio"]');

    expect(panel?.querySelectorAll("fieldset")).toHaveLength(1);
    expect(choices).toHaveLength(2);
    expect(fieldset?.querySelector("legend")?.textContent).toBe("Choose game mode");
    expect(Array.from(choices ?? [], choice => choice.name)).toEqual(["game-mode", "game-mode"]);
    expect(fieldset?.querySelector('[role="radiogroup"]')).toBeNull();
  });

  it("[REQ-UI-014] marks the saved mode and division as selected in setup", () => {
    const modeRoot = document.createElement("div");
    modeRoot.innerHTML = intro(state({ mode: "champion", setupStep: "mode", setupCursor: 1 }));
    const divisionRoot = document.createElement("div");
    divisionRoot.innerHTML = intro(state({ division: "weight", setupStep: "division", setupCursor: 1 }));

    expect(modeRoot.querySelector<HTMLInputElement>("#mode-champion")?.checked).toBe(true);
    expect(modeRoot.querySelector('label[for="mode-champion"]')?.classList.contains("is-active")).toBe(true);
    expect(divisionRoot.querySelector<HTMLInputElement>("#division-weight")?.checked).toBe(true);
    expect(divisionRoot.querySelector('label[for="division-weight"]')?.classList.contains("is-active")).toBe(true);
  });

  it("[REQ-UI-014] shows the saved mode before presenting the division choice", () => {
    const current = state({ setupStep: "division", mode: "champion" });
    const root = document.createElement("div");
    root.innerHTML = intro(current);
    const panel = root.querySelector(".intro-mode-panel");

    expect(panel?.querySelector(".setup-summary")?.textContent).toContain("Game mode: Champion");
    expect(panel?.querySelector('[data-setup-step="mode"]')).not.toBeNull();
    expect(panel?.querySelector("legend")?.textContent).toBe("Choose division");
    expect(panel?.querySelectorAll("fieldset")).toHaveLength(1);
    expect(panel?.querySelector("#start")).toBeNull();
    expect(panel?.querySelector("#continue-setup")?.textContent).toContain("Continue");
  });

  it("renders the selected weight and continuation control in the weight stage", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state({ division: "weight", weight: "-73", setupStep: "weight" }));
    const panel = root.querySelector(".intro-mode-panel");

    const choices = panel?.querySelector("fieldset");
    const continueButton = panel?.querySelector("#confirm-weight");

    expect(choices?.querySelector("legend")?.textContent).toBe("Choose weight class");
    expect(choices?.querySelector<HTMLSelectElement>("#weight-class")?.value).toBe("-73");
    expect(continueButton?.textContent).toContain("Continue");
    expect(continueButton?.closest("fieldset")).toBeNull();
    expect(panel?.querySelector("#start")).toBeNull();
  });

  it("[REQ-UI-015] shows scoring and target context with Start in the final setup stage", () => {
    const current = state({ setupStep: "length", target: 5, lengthIndex: 1 });
    const root = document.createElement("div");
    root.innerHTML = `${intro(current)}${advanced(current)}`;
    const setupPanel = root.querySelector(".intro-mode-panel");

    expect(setupPanel?.querySelector(".setup-rule")?.textContent).toBe("The higher number wins the point. Tied numbers leave the score unchanged.");
    expect(setupPanel?.querySelector(".start-context")?.textContent).toBe("First to 5 points");
    expect(setupPanel?.querySelector("#start")?.textContent).toContain("Start match");
  });

  it("puts the match length on the full clickable choice card", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state({ setupStep: "length" }));
    const input = root.querySelector<HTMLInputElement>("#length-3");
    const card = input?.closest("label");

    expect(input?.type).toBe("radio");
    expect(input?.name).toBe("match-length");
    expect(input?.dataset.length).toBe("3");
    expect(input?.checked).toBe(true);
    expect(card?.htmlFor).toBe("length-3");
  });

  it("[REQ-KEYBOARD-008] disables match length and Start controls while a draw is in progress", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state({ setupStep: "length", busy: true }));
    const choices = Array.from(root.querySelectorAll<HTMLInputElement>('input[name="match-length"]'));

    expect(choices).toHaveLength(3);
    expect(choices.every(choice => choice.disabled)).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("#start")?.disabled).toBe(true);
  });

  it("renders an accessible seed dialog when requested", () => {
    const markup = advanced(state({ seedModalOpen: true, seedDraft: "dojo-42" }));

    expect(markup).toContain('<dialog id="seed-dialog"');
    expect(markup).toContain('aria-labelledby="seed-dialog-title"');
    expect(markup).not.toContain('role="dialog"');
    expect(markup).not.toContain("aria-modal");
    expect(markup).toContain('id="replay-seed"');
    expect(markup).toContain('<form method="dialog"');
    const root = document.createElement("div");
    root.innerHTML = markup;
    expect(root.querySelector<HTMLButtonElement>("#save-seed")?.type).toBe("submit");
    expect(root.querySelector<HTMLButtonElement>("#save-seed")?.value).toBe("save");
    expect(markup).toContain("replay the same matchups, as long as the Budokon judoka catalogue has not changed");
  });

  it("places secondary setup utilities inside a collapsed Game settings disclosure", () => {
    const root = document.createElement("div");
    root.innerHTML = advanced(state());
    const settings = root.querySelector<HTMLDetailsElement>("details.footer-settings");

    expect(settings?.open).toBe(false);
    expect(settings?.querySelector("summary")?.textContent).toBe("Game settings");
    expect(settings?.querySelector("#seed-button")).not.toBeNull();
    expect(settings?.querySelector("#sound-enabled")).not.toBeNull();
    expect(settings?.querySelector("#reset-player-progress")?.textContent).toBe("Reset player progress");
  });

  it("shows the player's cumulative metrics without merging them into the match setup score", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state({
      playerProfile: { ...createEmptyPlayerProfile("profile-1"), totalXp: 80, completedMatches: 1, wins: 1, winRate: 1, bestMatchWinStreak: 1 }
    }));

    expect(root.querySelector('[aria-label="Player progress"]')?.textContent).toContain("80 XP");
    expect(root.querySelector('[aria-label="Player progress"]')?.textContent).toContain("Completed matches1");
    expect(root.querySelector('[aria-label="Match score:"]')).toBeNull();
  });

  it("renders replay seeds as text in the settings button", () => {
    const replaySeed = '"><img src=x onerror="alert(1)"&';
    const root = document.createElement("div");
    root.innerHTML = advanced(state({ replaySeed }));

    expect(root.querySelector<HTMLButtonElement>("#seed-button")?.textContent).toBe(`Replay seed: ${replaySeed}`);
    expect(root.querySelector("#seed-button img")).toBeNull();
  });

  it("keeps prior setup choices compact and drops introductory copy after the first step", () => {
    const root = document.createElement("div");
    root.innerHTML = intro(state({ setupStep: "length", division: "weight", mode: "champion" }));

    expect(root.querySelectorAll(".setup-summary")).toHaveLength(1);
    expect(root.querySelector("#intro-title")?.textContent).toBe("Customise match");
    expect(root.querySelector(".setup-context [aria-label='Change game mode']")).not.toBeNull();
    expect(root.querySelector(".setup-context [aria-label='Change division']")).not.toBeNull();
    expect(root.querySelector(".intro-lede")).toBeNull();
    expect(root.querySelector(".intro-footnote")).toBeNull();
  });
});
