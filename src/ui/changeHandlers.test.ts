import { describe, expect, it, vi } from "vitest";
import { handleChangeEvent } from "./changeHandlers";
import { createMockGameState, createChangeEvent } from "../test/mocks";

describe("handleChangeEvent", () => {
  it("[REQ-UI-034] keeps the division step active after selecting Weight", () => {
    const state = createMockGameState({ division: "absolute", setupStep: "division" });
    const input = document.createElement("input");
    input.type = "radio";
    input.dataset.division = "weight";
    input.checked = true;
    const root = document.createElement("div");

    const handlers = {
      render: vi.fn(),
      persistPreferences: vi.fn(),
      setSoundEnabled: vi.fn()
    };

    handleChangeEvent(createChangeEvent(input), state, root, handlers);

    expect(state.division).toBe("weight");
    expect(state.setupStep).toBe("division");
    expect(handlers.persistPreferences).toHaveBeenCalledOnce();
    expect(handlers.render).toHaveBeenCalledOnce();
  });

  it("updates the selected mode without advancing the current step", () => {
    const state = createMockGameState({ mode: "classic", setupStep: "mode" });
    const input = document.createElement("input");
    input.type = "radio";
    input.dataset.introMode = "champion";
    input.checked = true;
    const root = document.createElement("div");

    const handlers = {
      render: vi.fn(),
      persistPreferences: vi.fn(),
      setSoundEnabled: vi.fn()
    };

    handleChangeEvent(createChangeEvent(input), state, root, handlers);

    expect(state.mode).toBe("champion");
    expect(handlers.persistPreferences).toHaveBeenCalled();
    expect(handlers.render).toHaveBeenCalled();
    expect(state.setupStep).toBe("mode");
  });

  it("updates weight class when weight-class input changes", () => {
    const state = createMockGameState({ weight: "random" });
    const input = document.createElement("select");
    input.id = "weight-class";
    input.innerHTML = '<option value="-73">-73 kg</option>';
    input.value = "-73";
    const root = document.createElement("div");
    root.append(input);
    document.body.append(root);

    const handlers = {
      render: vi.fn(),
      persistPreferences: vi.fn(),
      setSoundEnabled: vi.fn()
    };

    handleChangeEvent(createChangeEvent(input), state, root, handlers);

    expect(state.weight).toBe("-73");
    expect(handlers.persistPreferences).toHaveBeenCalled();
    expect(handlers.render).toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
  });

  it("[REQ-UI-010] keeps seed dialog edits in the draft until they are saved", () => {
    const state = createMockGameState({
      replaySeed: "old-seed",
      seedModalOpen: true,
      seedDraft: "old-seed"
    });
    const input = document.createElement("input");
    input.id = "replay-seed";
    input.value = "new-seed";
    const handlers = {
      render: vi.fn(),
      persistPreferences: vi.fn(),
      setSoundEnabled: vi.fn()
    };

    handleChangeEvent(createChangeEvent(input), state, document.createElement("div"), handlers);

    expect(state.seedDraft).toBe("new-seed");
    expect(state.replaySeed).toBe("old-seed");
    expect(handlers.render).not.toHaveBeenCalled();
    expect(handlers.persistPreferences).not.toHaveBeenCalled();
  });

  it("forwards a sound toggle and stores the preference", () => {
    const previousPreference = localStorage.getItem("judokon.soundEnabled");
    const state = createMockGameState();
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = "sound-enabled";
    input.checked = true;
    const root = document.createElement("div");

    const handlers = {
      render: vi.fn(),
      persistPreferences: vi.fn(),
      setSoundEnabled: vi.fn()
    };

    try {
      handleChangeEvent(createChangeEvent(input), state, root, handlers);

      expect(handlers.setSoundEnabled).toHaveBeenCalledWith(true);
      expect(localStorage.getItem("judokon.soundEnabled")).toBe("true");
    } finally {
      if (previousPreference === null) localStorage.removeItem("judokon.soundEnabled");
      else localStorage.setItem("judokon.soundEnabled", previousPreference);
    }
  });
});
