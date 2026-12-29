import { describe, expect, it } from "vitest";
import { metricGridComponent, modalDialogComponent, setupFieldsetComponent } from "./markup";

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

  it("renders reusable metrics as escaped semantic definition-list entries", () => {
    const root = document.createElement("div");
    root.innerHTML = metricGridComponent([
      { label: "Player XP", value: "50 XP" },
      { label: "Best win streak", value: '<img src=x onerror="x">' }
    ]);

    expect(root.querySelector("dl")?.className).toBe("metric-grid");
    expect(root.querySelectorAll(".metric")).toHaveLength(2);
    expect(root.querySelector("dt")?.textContent).toBe("Player XP");
    expect(root.querySelectorAll("dd")[1]?.textContent).toBe('<img src=x onerror="x">');
    expect(root.querySelector("img")).toBeNull();
  });
});
