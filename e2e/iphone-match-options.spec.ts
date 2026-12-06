import { expect, test } from "@playwright/test";
import { mockBudokonDraw } from "./support/budokon";

import { capture, expectTapTarget, tapInView } from "./support/mobile";

test("iPhone match options stay out of the stat grid and support Sound, Quit and Undo by touch", async ({ page, browserName, hasTouch }, info) => {
  expect(browserName).toBe("webkit");
  expect(hasTouch).toBe(true);
  await mockBudokonDraw(page);
  await page.route("**/api/tactical-assessment", route => route.fulfill({ status: 503, json: {} }));
  await page.addInitScript(() => localStorage.setItem("judokon.noticeDuration", "manual"));
  await page.goto("/");
  await tapInView(page.getByRole("button", { name: "Play now" }));
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();

  const stats = page.getByRole("region", { name: "Stat selection" }).getByRole("button");
  await expect(stats).toHaveCount(5);
  for (const stat of await stats.all()) await expectTapTarget(stat);
  await expect(page.locator(".action-dock")).toHaveCount(0);
  await capture(page, info, "stat-selection");
  await expect(page.getByRole("complementary", { name: "Opponent intel" })).toBeVisible();

  const options = page.locator("details.match-options");
  const summary = options.locator("summary");
  const sound = options.getByRole("button", { name: "Sound: Off" });
  await expect(sound).toBeHidden();
  await summary.scrollIntoViewIfNeeded();
  await expectTapTarget(summary);
  await summary.tap();
  await expect(options).toHaveAttribute("open", "");
  await sound.scrollIntoViewIfNeeded();
  await expectTapTarget(sound);
  await sound.tap();
  await expect(options.getByRole("button", { name: "Sound: On" })).toHaveAttribute("aria-pressed", "true");
  await expect(options).toHaveAttribute("open", "");

  const quit = options.getByRole("button", { name: /Quit match/ });
  await quit.scrollIntoViewIfNeeded();
  await expectTapTarget(quit);
  await quit.tap();
  const notice = page.getByRole("group", { name: "Notification" });
  const undo = notice.getByRole("button", { name: "Undo quit" });
  await expectTapTarget(undo);
  await undo.tap();
  await expect(notice).toBeHidden();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  await expect(options).not.toHaveAttribute("open");
  const glossary = page.locator("details.stat-glossary");
  await glossary.locator("summary").tap();
  await expect(glossary.getByText("Grip fighting")).toBeVisible();
  await page.locator('[data-stat="power"]').tap();
  await expect(page.locator(".result-panel")).toBeVisible();
  await expectTapTarget(page.getByRole("button", { name: "Next round" }));
});
