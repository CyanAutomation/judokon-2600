import { describe, expect, it } from "vitest";
import { shouldHandleKeyboardEvent, shouldPlayKeyboardTick } from "./keyboardGuards";
import { createKeyboardEvent } from "../test/mocks";

describe("keyboard event guards", () => {
  it("lets editable controls handle their own keys but permits game choice inputs", () => {
    const textInput = document.createElement("input");
    const choiceInput = document.createElement("input");
    choiceInput.className = "choice-input";
    const textEvent = createKeyboardEvent("Enter");
    const choiceEvent = createKeyboardEvent("Enter");

    Object.defineProperty(textEvent, "target", { value: textInput });
    Object.defineProperty(choiceEvent, "target", { value: choiceInput });
    expect(shouldHandleKeyboardEvent(textEvent)).toBe(false);
    expect(shouldHandleKeyboardEvent(choiceEvent)).toBe(true);
  });

  it("leaves focused utility buttons and summaries to their native keyboard actions", () => {
    const button = document.createElement("button");
    const summary = document.createElement("summary");
    const buttonEvent = createKeyboardEvent("Enter");
    const summaryEvent = createKeyboardEvent("Enter");
    Object.defineProperty(buttonEvent, "target", { value: button });
    Object.defineProperty(summaryEvent, "target", { value: summary });

    expect(shouldHandleKeyboardEvent(buttonEvent)).toBe(false);
    expect(shouldHandleKeyboardEvent(summaryEvent)).toBe(false);
  });

  it("requires gameplay focus for bare character shortcuts", () => {
    const outsideEvent = createKeyboardEvent("c");
    const game = document.createElement("main");
    game.setAttribute("data-keyboard-shortcut-scope", "gameplay");
    const choice = document.createElement("input");
    choice.className = "choice-input";
    game.append(choice);
    const inGameEvent = createKeyboardEvent("c");
    Object.defineProperty(inGameEvent, "target", { value: choice });

    expect(shouldHandleKeyboardEvent(outsideEvent)).toBe(false);
    expect(shouldHandleKeyboardEvent(inGameEvent)).toBe(true);
  });

  it("keeps Space and other non-shortcut keyboard commands available", () => {
    expect(shouldHandleKeyboardEvent(createKeyboardEvent(" "))).toBe(true);
    expect(shouldHandleKeyboardEvent(createKeyboardEvent("Enter"))).toBe(true);
  });

  it("keeps text entry and modified character keys out of gameplay shortcuts", () => {
    const game = document.createElement("main");
    game.setAttribute("data-keyboard-shortcut-scope", "gameplay");
    const textInput = document.createElement("input");
    game.append(textInput);
    const textEvent = createKeyboardEvent("c");
    const modifiedEvent = createKeyboardEvent("c", { ctrlKey: true });
    Object.defineProperty(textEvent, "target", { value: textInput });
    Object.defineProperty(modifiedEvent, "target", { value: game });

    expect(shouldHandleKeyboardEvent(textEvent)).toBe(false);
    expect(shouldHandleKeyboardEvent(modifiedEvent)).toBe(false);
  });

  it("allows bare character shortcuts from focused match action controls", () => {
    const actions = document.createElement("div");
    actions.setAttribute("data-keyboard-shortcut-scope", "gameplay");
    actions.className = "game-actions";
    const next = document.createElement("button");
    actions.append(next);
    const event = createKeyboardEvent("q");
    Object.defineProperty(event, "target", { value: next });

    expect(shouldHandleKeyboardEvent(event)).toBe(true);
  });

  it.each([
    ["1", true],
    ["ArrowDown", true],
    ["Enter", true],
    ["z", false]
  ])("classifies %s as a %s keyboard tick", (key, expected) => {
    expect(shouldPlayKeyboardTick(key)).toBe(expected);
  });
});
