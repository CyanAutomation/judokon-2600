import { describe, expect, it } from "vitest";
import { actionButton, actionGroup, primaryButton, quietButton } from "./buttons";

describe("buttons", () => {
  it("uses a shared action button primitive for primary and quiet variants", () => {
    const root = document.createElement("div");
    root.innerHTML = actionButton("continue", "Continue <now>", "primary", true, "Enter");
    const button = root.querySelector<HTMLButtonElement>("#continue");

    expect(button?.classList.contains("control--primary")).toBe(true);
    expect(button?.classList.contains("touch-target")).toBe(true);
    expect(button?.disabled).toBe(true);
    expect(button?.textContent).toContain("Continue <now>");
    expect(button?.querySelector("kbd")?.textContent).toBe("Enter");
    expect(button?.querySelector("script")).toBeNull();
  });

  it("supports native submit and return-value semantics for dialog actions", () => {
    const root = document.createElement("div");
    root.innerHTML = primaryButton("save", "Use seed", "Enter", false, { type: "submit", value: "save" });
    const button = root.querySelector<HTMLButtonElement>("#save");

    expect(button?.type).toBe("submit");
    expect(button?.value).toBe("save");
  });

  it("shows the keyboard hint visually and exposes it to assistive technology", () => {
    const root = document.createElement("div");
    root.innerHTML = primaryButton("next-enabled", "Next", "Enter", false)
      + primaryButton("next-disabled", "Next", "Enter", true);
    const enabled = root.querySelector<HTMLButtonElement>("#next-enabled");
    const disabled = root.querySelector<HTMLButtonElement>("#next-disabled");

    expect(enabled?.disabled).toBe(false);
    expect(disabled?.disabled).toBe(true);
    expect(enabled?.querySelector("kbd")?.textContent).toBe("Enter");
    expect(enabled?.querySelector("kbd")?.closest(".shortcut-hint")?.getAttribute("aria-hidden")).toBe("true");
    expect(enabled?.querySelector(".visually-hidden")?.textContent).toContain("Shortcut: Enter");
  });

  it("shows a quiet button's label and keyboard shortcut", () => {
    const root = document.createElement("div");
    root.innerHTML = quietButton("copy", "Copy", "Ctrl+C");
    const button = root.querySelector<HTMLButtonElement>("#copy");

    expect(button?.textContent).toContain("Copy");
    expect(button?.querySelector("kbd")?.textContent).toBe("Ctrl+C");
    expect(button?.querySelector(".visually-hidden")?.textContent).toContain("Shortcut: Ctrl+C");
  });

  it("labels a related action group for assistive technology", () => {
    const root = document.createElement("div");
    root.innerHTML = actionGroup(primaryButton("start", "Start match", "Enter"), {
      label: "Setup actions"
    });
    const group = root.querySelector<HTMLElement>('[role="group"][aria-label="Setup actions"]');

    expect(group?.querySelector<HTMLButtonElement>("#start")?.textContent).toContain("Start match");
  });
});
