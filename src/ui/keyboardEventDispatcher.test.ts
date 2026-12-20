import { describe, expect, it, vi } from "vitest";
import { createMockGameState, createMockMatch, createKeyboardEvent } from "../test/mocks";
import { handleGlobalKeyboardEvent, type GlobalKeyboardActions } from "./keyboardEventDispatcher";

function actions(): GlobalKeyboardActions {
  return {
    keyboardTick: vi.fn(),
    handleIntro: vi.fn(),
    handleMatch: vi.fn()
  };
}

describe("handleGlobalKeyboardEvent", () => {
  it("leaves modal keys to the native dialog without dispatching game shortcuts", () => {
    const event = createKeyboardEvent("Escape", { cancelable: true });
    const handlers = actions();

    handleGlobalKeyboardEvent(event, createMockGameState({ seedModalOpen: true }), handlers);

    expect(event.defaultPrevented).toBe(false);
    expect(handlers.keyboardTick).not.toHaveBeenCalled();
    expect(handlers.handleIntro).not.toHaveBeenCalled();
    expect(handlers.handleMatch).not.toHaveBeenCalled();
  });

  it("leaves editable input events to the browser", () => {
    const event = createKeyboardEvent("ArrowDown");
    Object.defineProperty(event, "target", { value: document.createElement("input") });
    const handlers = actions();

    handleGlobalKeyboardEvent(event, createMockGameState(), handlers);

    expect(handlers.keyboardTick).not.toHaveBeenCalled();
    expect(handlers.handleIntro).not.toHaveBeenCalled();
    expect(handlers.handleMatch).not.toHaveBeenCalled();
  });

  it("ticks navigation keys and sends events to the active screen", () => {
    const event = createKeyboardEvent("ArrowDown");
    const handlers = actions();

    handleGlobalKeyboardEvent(event, createMockGameState(), handlers);

    expect(handlers.keyboardTick).toHaveBeenCalledOnce();
    expect(handlers.handleIntro).toHaveBeenCalledWith(event);
    expect(handlers.handleMatch).not.toHaveBeenCalled();

    const matchEvent = createKeyboardEvent("q");
    const matchHandlers = actions();
    handleGlobalKeyboardEvent(
      matchEvent,
      createMockGameState({ match: createMockMatch() }),
      matchHandlers
    );

    expect(matchHandlers.keyboardTick).not.toHaveBeenCalled();
    expect(matchHandlers.handleMatch).not.toHaveBeenCalled();
    expect(matchHandlers.handleIntro).not.toHaveBeenCalled();
  });

  it("dispatches a bare character shortcut from the focused gameplay scope", () => {
    const game = document.createElement("main");
    game.setAttribute("data-keyboard-shortcut-scope", "gameplay");
    const choice = document.createElement("input");
    choice.className = "choice-input";
    game.append(choice);
    const event = createKeyboardEvent("h");
    Object.defineProperty(event, "target", { value: choice });
    const handlers = actions();

    handleGlobalKeyboardEvent(event, createMockGameState(), handlers);

    expect(handlers.keyboardTick).toHaveBeenCalledOnce();
    expect(handlers.handleIntro).toHaveBeenCalledWith(event);
    expect(handlers.handleMatch).not.toHaveBeenCalled();
  });

  it("dispatches an in-scope character shortcut to the active match", () => {
    const game = document.createElement("main");
    game.setAttribute("data-keyboard-shortcut-scope", "gameplay");
    const choice = document.createElement("input");
    choice.className = "choice-input";
    game.append(choice);
    const event = createKeyboardEvent("1");
    Object.defineProperty(event, "target", { value: choice });
    const handlers = actions();

    handleGlobalKeyboardEvent(
      event,
      createMockGameState({ match: createMockMatch() }),
      handlers
    );

    expect(handlers.handleMatch).toHaveBeenCalledWith(event);
    expect(handlers.handleIntro).not.toHaveBeenCalled();
  });
});
