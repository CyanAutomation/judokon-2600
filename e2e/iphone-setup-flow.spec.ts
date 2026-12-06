import { expect, test } from "@playwright/test";
import { capture, expectNoPageOverflow, expectTapTarget, tapInView } from "./support/mobile";
import { mockBudokonDraw } from "./support/budokon";

test("Play now starts the advertised match with one tap", async ({ page }, info) => {
  await mockBudokonDraw(page);
  await page.goto("/");
  const play = page.getByRole("button", { name: "Play now" });
  await expect(play).toHaveClass(/control--primary/);
  await expect(play).toHaveAccessibleDescription("Classic Battle · Open weight · First to 3");
  await expectTapTarget(page.locator('label[for="mode-champion"]'));
  await capture(page, info, "play-now");
  await tapInView(play);
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  await expect(page.locator(".scoreboard")).toContainText("First to 3");
});

test("Champion, -81 kg and Long can be selected on a short phone", async ({ page }, info) => {
  await mockBudokonDraw(page);
  await page.goto("/");
  await tapInView(page.locator('label[for="mode-champion"]'));
  await tapInView(page.getByRole("button", { name: /Customise match/ }));
  await tapInView(page.locator('label[for="division-weight"]'));
  await tapInView(page.locator("#continue-setup"));
  // Select the value through the native control; Playwright does not render
  // the iOS picker UI itself.
  const weight = page.getByLabel("Match by weight class");
  await expectTapTarget(weight);
  await weight.selectOption("-81");
  await tapInView(page.locator("#confirm-weight"));
  await expect(page.getByRole("group", { name: "Selected match settings" })).toContainText("Champion");
  for (const n of [3, 5, 10]) await expectTapTarget(page.locator(`label[for="length-${n}"]`));
  await expectNoPageOverflow(page);
  await capture(page, info, "match-length");
  await tapInView(page.locator('label[for="length-10"]'));
  await tapInView(page.locator("#start"));
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  await expect(page.locator("header")).toContainText("Champion");
  await expect(page.locator("header")).toContainText("-81 kg");
  await expect(page.locator(".scoreboard")).toContainText("First to 10");
});
