import { describe, expect, it } from "vitest";
import { actionRow, badge, definitionList, disclosure, surface, terminalMenu, valueList } from "./containers";

describe("containers", () => {
  describe("surface", () => {
    it.each(["section", "aside"] as const)("renders the requested %s landmark with its label and content", (tag) => {
      const root = document.createElement("div");
      root.innerHTML = surface(tag, "fighter-card", "Your judoka", "<p>Player</p>");
      const landmark = root.querySelector(`${tag}[aria-label='Your judoka']`);

      expect(landmark?.tagName).toBe(tag.toUpperCase());
      expect(landmark?.textContent).toContain("Player");
    });

    it("escapes class names and labels for security", () => {
      const markup = surface("section", 'bad" class="', 'label"><script>', "content");
      expect(markup).toContain('&quot;');
      expect(markup).toContain("&lt;script&gt;");
    });

  });

  describe("terminalMenu", () => {
    it("[REQ-KEYBOARD-008] keeps the menu shell present and describes keyboard and touch navigation", () => {
      const root = document.createElement("div");
      root.innerHTML = terminalMenu('<label for="option">Option</label>');

      const menu = root.querySelector(".terminal-menu");
      const help = root.querySelector(".menu-help");

      expect(menu?.textContent).toContain("Option");
      expect(menu?.hasAttribute("role")).toBe(false);
      expect(help?.textContent?.replace(/\s+/g, " ").trim()).toContain("Tap a choice to select it. Use Continue when ready.");
      expect(help?.querySelector('[aria-hidden="true"]')?.textContent).toBe("↑ ↓");
      expect(help?.querySelector(".menu-help__touch")?.textContent).toContain("Tap a choice");
      expect(help?.querySelector(".menu-help__touch")?.textContent).toContain("Use Continue");
    });

    it("names the action used after selecting a choice", () => {
      const root = document.createElement("div");
      root.innerHTML = terminalMenu("<label>Quick</label>", "Start match");
      expect(root.querySelector(".menu-help")?.textContent).toContain("Use Start match when ready.");
    });
  });

  it("provides labeled reusable action rows and collapsed disclosures", () => {
    const root = document.createElement("div");
    root.innerHTML = actionRow("Match actions", "<button>Next</button>", "game-actions", {
      mobileSticky: true,
      shortcutScope: "gameplay"
    })
      + disclosure("Details", "<p>More information</p>", "support-details");

    const actions = root.querySelector('[role="group"][aria-label="Match actions"]');
    expect(actions?.getAttribute("data-keyboard-shortcut-scope")).toBe("gameplay");
    expect(actions?.classList.contains("action-row--mobile-sticky")).toBe(true);
    expect(actions?.querySelector("button")?.textContent).toBe("Next");
    const details = root.querySelector<HTMLDetailsElement>("details.disclosure.support-details");
    expect(details?.open).toBe(false);
    expect(details?.querySelector("summary")?.textContent).toBe("Details");
    expect(details?.querySelector(".disclosure-content")?.textContent).toBe("More information");
  });

  describe("definitionList", () => {
    it("renders reusable labeled values with shared classes and escaped text", () => {
      const root = document.createElement("div");
      root.innerHTML = definitionList([
        { label: "Final score", value: "3–1" },
        { label: "Note", value: "<script>" },
      ], "match-summary-list");
      const list = root.querySelector<HTMLDListElement>("dl.definition-list");

      expect(list?.classList.contains("match-summary-list")).toBe(true);
      expect(list?.querySelectorAll("div")).toHaveLength(2);
      expect(list?.querySelector("dt")?.textContent).toBe("Final score");
      expect(list?.querySelector("dd")?.textContent).toBe("3–1");
      expect(list?.querySelectorAll("dd")[1]?.textContent).toBe("<script>");
      expect(list?.querySelector("script")).toBeNull();
    });
  });

  describe("display primitives", () => {
    it("renders reusable badges and labeled values into semantic DOM", () => {
      const root = document.createElement("div");
      root.innerHTML = `${badge("Rare", "rarity rarity-rare")}${valueList([
        { label: "Power", value: "8" },
        { label: "Technique", value: "??", valueClassName: "hidden-value" },
      ], "fighter-stat-list", "Opponent stats")}`;

      expect(root.querySelector(".badge.rarity.rarity-rare")?.textContent).toBe("Rare");
      const stats = root.querySelector('[aria-label="Opponent stats"]');
      expect(stats?.tagName).toBe("UL");
      expect(Array.from(stats?.querySelectorAll("li") ?? [], row => row.textContent?.trim()))
        .toEqual(["Power8", "Technique??"]);
      expect(stats?.querySelector(".hidden-value")?.textContent).toBe("??");
    });
  });
});
