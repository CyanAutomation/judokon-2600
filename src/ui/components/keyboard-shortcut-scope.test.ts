import { describe, expect, it } from "vitest";
import { keyboardShortcutScope } from "./keyboard-shortcut-scope";

describe("keyboardShortcutScope", () => {
  it("renders the reusable gameplay scope attribute", () => {
    expect(keyboardShortcutScope("gameplay")).toBe('data-keyboard-shortcut-scope="gameplay"');
  });
});
