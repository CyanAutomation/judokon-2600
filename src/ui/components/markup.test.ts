import { describe, expect, it } from "vitest";
import { modalDialogComponent, setupFieldsetComponent } from "./markup";

describe("reusable semantic markup components", () => {
  it("wraps native choices in a fieldset named by its visible legend", () => {
    const root = document.createElement("div");
    root.innerHTML = setupFieldsetComponent(
      "Choose game mode",
      '<div class="terminal-menu"><input type="radio" name="mode"></div>'
    );
    const fieldset = root.querySelector("fieldset");

    expect(fieldset?.querySelector("legend")?.textContent).toBe("Choose game mode");
    expect(fieldset?.querySelector<HTMLInputElement>('input[type="radio"]')?.name).toBe("mode");
    expect(fieldset?.querySelector('[role="radiogroup"]')).toBeNull();
  });

  it("renders a native modal dialog with a visible-title reference and no redundant ARIA", () => {
    const root = document.createElement("div");
    root.innerHTML = modalDialogComponent({
      id: "seed-dialog",
      labelledBy: "seed-dialog-title",
      className: "panel seed-dialog",
      content: '<h1 id="seed-dialog-title">Set a replay seed</h1>'
    });
    const dialog = root.querySelector("dialog");

    expect(dialog?.id).toBe("seed-dialog");
    expect(dialog?.getAttribute("aria-labelledby")).toBe("seed-dialog-title");
    expect(dialog?.getAttribute("role")).toBeNull();
    expect(dialog?.hasAttribute("aria-modal")).toBe(false);
  });
});
