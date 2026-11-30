import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BudokonClient } from "../api/budokon";
import {
  handleCloseSeedModal,
  handleOpenSeedModal,
  handleSaveReplaySeed,
  handleSetupStepClick,
  chooseLength,
  start,
  type OrchestratorDeps
} from "../game/orchestrator";
import { persistPreferences, type GameState, type SetupStep } from "../state";
import { createMockGameState, createMockJudoka, stubShowModal } from "../test/mocks";
import { handleChangeEvent } from "./changeHandlers";
import { handleClickEvent } from "./clickHandlers";
import { renderApp } from "./render";

function createInteractiveApp(state: GameState) {
  const root = document.createElement("div");
  document.body.append(root);

  const drawBatch = vi.fn(async (_seed: string, count: number) =>
    Array.from({ length: count }, (_, index) => createMockJudoka(`draw-${index}`))
  );
  const client = { drawBatch } as unknown as BudokonClient;
  const render = () => renderApp(root, state, returnValue => {
    if (returnValue === "save") handleSaveReplaySeed(state, state.seedDraft ?? state.replaySeed, deps);
    else handleCloseSeedModal(state, deps);
  });
  const deps = { client, render } as OrchestratorDeps;
  let startOperation: Promise<void> | undefined;

  const handlers = {
    start: (seed?: string) => { startOperation = start(state, deps, state.target, seed); },
    copyReplaySeed: async () => undefined,
    next: async () => undefined,
    resolve: () => undefined,
    clearAndExit: () => undefined,
    setSetupStep: (step: SetupStep) => handleSetupStepClick(state, step, deps),
    openSeedModal: () => handleOpenSeedModal(state, deps),
  };

  root.addEventListener("click", event => handleClickEvent(event, state, handlers));
  root.addEventListener("submit", event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.method !== "dialog") return;
    event.preventDefault();
    const submitter = (event as SubmitEvent).submitter as HTMLButtonElement | null;
    form.closest<HTMLDialogElement>("dialog")?.close(submitter?.value ?? "");
  });
  root.addEventListener("change", event => {
    handleChangeEvent(event, state, root, {
      render,
      persistPreferences: () => persistPreferences(state),
      setSoundEnabled: () => undefined
    });
    const input = event.target as HTMLInputElement;
    if (input.dataset.length && input.checked) chooseLength(state, Number(input.dataset.length), deps);
  });
  render();

  return {
    root,
    state,
    drawBatch,
    getStartOperation: () => startOperation
  };
}

beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
  restoreShowModal = stubShowModal();
});

let restoreShowModal: (() => void) | undefined;

afterEach(() => {
  restoreShowModal?.();
  restoreShowModal = undefined;
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
});

describe("setup choices", () => {
  it.each([
    {
      description: "mode",
      state: { setupStep: "mode" as const, mode: "classic" as const, division: "absolute" as const },
      selector: "#mode-champion",
      expectedStep: "division",
      expectedLegend: "Choose division",
      expectedSummary: "Game mode: Champion",
      preferenceKey: "judokon.gameMode",
      preferenceValue: "champion"
    },
    {
      description: "division",
      state: { setupStep: "division" as const, mode: "classic" as const, division: "absolute" as const },
      selector: "#division-weight",
      expectedStep: "weight",
      expectedLegend: "Choose weight class",
      expectedSummary: "Division: Weight class",
      preferenceKey: "judokon.divisionMode",
      preferenceValue: "weight"
    }
  ])("[REQ-UI-034] choosing a new $description updates selection and waits for Continue", scenario => {
    const state = createMockGameState(scenario.state);
    const { root } = createInteractiveApp(state);

    root.querySelector<HTMLInputElement>(scenario.selector)!.click();

    expect(state.setupStep).toBe(scenario.description === "mode" ? "mode" : "division");
    expect(root.querySelector("fieldset legend")?.textContent).toBe(scenario.description === "mode" ? "Choose game mode" : "Choose division");
    expect(localStorage.getItem(scenario.preferenceKey)).toBe(scenario.preferenceValue);

    root.querySelector<HTMLButtonElement>("#continue-setup")!.click();

    expect(state.setupStep).toBe(scenario.expectedStep);
    expect(root.querySelector("fieldset legend")?.textContent).toBe(scenario.expectedLegend);
    expect(root.querySelector(".setup-context")?.textContent).toContain(scenario.expectedSummary);
  });

  it.each([
    {
      step: "mode" as const,
      selector: "#mode-classic",
      expectedLegend: "Choose division"
    },
    {
      step: "division" as const,
      selector: "#division-absolute",
      expectedLegend: "Choose match length"
    }
  ])("[REQ-UI-034] clicking the selected $step choice waits for explicit Continue", scenario => {
    const state = createMockGameState({ setupStep: scenario.step });
    const { root } = createInteractiveApp(state);

    root.querySelector<HTMLInputElement>(scenario.selector)!.click();

    expect(root.querySelector("fieldset legend")?.textContent).toBe(scenario.step === "mode" ? "Choose game mode" : "Choose division");

    root.querySelector<HTMLButtonElement>("#continue-setup")!.click();

    expect(root.querySelector("fieldset legend")?.textContent).toBe(scenario.expectedLegend);
  });

  it("[REQ-KEYBOARD-008] keeps the current setup stage when its selected choice is clicked during a draw", () => {
    const state = createMockGameState({ setupStep: "mode", busy: true });
    const { root } = createInteractiveApp(state);

    root.querySelector<HTMLInputElement>("#mode-classic")!.click();

    expect(state.setupStep).toBe("mode");
    expect(root.querySelector("fieldset legend")?.textContent).toBe("Choose game mode");
  });
});

describe("replay seed dialog", () => {
  it("[REQ-UI-010] dismisses through the native close event and restores focus without saving", () => {
    const state = createMockGameState({ setupStep: "mode", replaySeed: "original-seed" });
    const { root } = createInteractiveApp(state);
    root.querySelector<HTMLDetailsElement>(".footer-settings")!.open = true;
    root.querySelector<HTMLButtonElement>("#seed-button")!.click();

    const dialog = root.querySelector<HTMLDialogElement>("#seed-dialog")!;
    const close = vi.spyOn(dialog, "close");
    const input = dialog.querySelector<HTMLInputElement>("#replay-seed")!;
    input.value = "unsaved-seed";
    input.dispatchEvent(new Event("change", { bubbles: true }));

    root.querySelector<HTMLButtonElement>("#cancel-seed")!.click();

    expect(close).toHaveBeenCalledOnce();
    expect(state.seedModalOpen).toBe(false);
    expect(state.replaySeed).toBe("original-seed");
    expect(document.activeElement).toBe(root.querySelector("#seed-button"));
  });

  it("[REQ-UI-010] saves an edited replay seed only after the user chooses Use seed", () => {
    const state = createMockGameState({ setupStep: "mode", replaySeed: "original-seed" });
    const { root } = createInteractiveApp(state);
    root.querySelector<HTMLDetailsElement>(".footer-settings")!.open = true;

    root.querySelector<HTMLButtonElement>("#seed-button")!.click();

    const dialog = root.querySelector<HTMLDialogElement>('dialog[aria-labelledby="seed-dialog-title"]');
    const input = dialog?.querySelector<HTMLInputElement>("#replay-seed");
    expect(dialog?.querySelector("h1")?.textContent).toBe("Set a replay seed");
    expect(input?.value).toBe("original-seed");
    expect(document.activeElement).toBe(input);

    input!.value = "  next-seed  ";
    input!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(state.seedDraft).toBe("  next-seed  ");
    expect(state.replaySeed).toBe("original-seed");

    const close = vi.spyOn(dialog!, "close");
    dialog!.querySelector<HTMLButtonElement>("#save-seed")!.click();

    expect(close).toHaveBeenCalledWith("save");
    expect(state.replaySeed).toBe("next-seed");
    expect(state.seedModalOpen).toBe(false);
    expect(root.querySelector("dialog")).toBeNull();
    expect(root.querySelector<HTMLButtonElement>("#seed-button")?.textContent).toContain("next-seed");
  });

  it("[REQ-UI-010] keeps the saved replay seed when an edit is canceled", () => {
    const state = createMockGameState({ setupStep: "mode", replaySeed: "original-seed" });
    const { root } = createInteractiveApp(state);
    root.querySelector<HTMLDetailsElement>(".footer-settings")!.open = true;
    root.querySelector<HTMLButtonElement>("#seed-button")!.click();

    const input = root.querySelector<HTMLInputElement>("#replay-seed")!;
    input.value = "unsaved-seed";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    root.querySelector<HTMLButtonElement>("#cancel-seed")!.click();

    expect(state.replaySeed).toBe("original-seed");
    expect(state.seedDraft).toBe("unsaved-seed");
    expect(root.querySelector("dialog")).toBeNull();
  });
});

it("[REQ-UI-034] selects a match length without starting until Start match is activated", async () => {
  const state = createMockGameState({ setupStep: "length", replaySeed: "length-choice-seed" });
  const { root, drawBatch, getStartOperation } = createInteractiveApp(state);

  root.querySelector<HTMLInputElement>('#length-5')!.click();

  expect(state.target).toBe(5);
  expect(getStartOperation()).toBeUndefined();

  root.querySelector<HTMLButtonElement>("#start")!.click();

  const operation = getStartOperation();
  expect(operation).toBeDefined();
  await operation;

  expect(state.match?.target).toBe(5);
  expect(drawBatch).toHaveBeenCalledOnce();
  expect(root.querySelector('[aria-label^="Match score:"]')?.getAttribute("aria-label")).toContain("First to 5 points");
});
