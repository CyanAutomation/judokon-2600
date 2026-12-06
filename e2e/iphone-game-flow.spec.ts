import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { mockBudokonDraw } from "./support/budokon";

async function tapInView(target: Locator): Promise<void> {
  await expect(target).toBeEnabled();
  // Locator.tap() can scroll a control into view. Check geometry and hit testing
  // first so the test cannot conceal a clipped control or an overlapping dock.
  await expect.poll(() => target.evaluate((element) => {
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    const targetAtCentre = document.elementFromPoint(left + width / 2, top + height / 2);
    return {
      inViewport: left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1,
      unobstructed: targetAtCentre !== null && element.contains(targetAtCentre),
      touchSize: width >= 44 && height >= 44
    };
  }), { message: "The player should be able to see and tap the whole control without auto-scrolling" })
    .toEqual({ inViewport: true, unobstructed: true, touchSize: true });
  await target.tap();
}

async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: "disabled" });
  await info.attach(name, { path, contentType: "image/png" });
}

async function expectNoPageOverflow(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() =>
    Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth + 1
  )).toBe(true);
}

test("an iPhone player can finish a Quick match and replay by touch", async ({ page, browserName, hasTouch }, info) => {
  expect(browserName, "The iPhone smoke project must run in WebKit").toBe("webkit");
  expect(hasTouch, "The iPhone smoke project must enable touch").toBe(true);
  expect(page.viewportSize()?.width ?? Number.POSITIVE_INFINITY, "The iPhone smoke project needs a viewport narrower than 450 CSS pixels").toBeLessThan(450);

  await mockBudokonDraw(page);
  // Fix only the generated replay seed. Every screen and transition remains
  // real, with the ordinary Budokon simulator choosing the synthetic fighters.
  await page.addInitScript(() => {
    Object.defineProperty(crypto, "randomUUID", { value: () => "00000000-0000-4000-8000-000000000001" });
  });
  // Dojo notes are optional and outside the core match path; no live API needed.
  await page.route("**/api/tactical-assessment", (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto("/");

  const quickStart = page.getByRole("button", { name: "Quick start" });
  const battle = page.locator(".battle-layout");
  const selecting = page.getByRole("heading", { name: "Choose a stat" });
  const power = page.locator('[data-stat="power"]');
  const result = page.locator(".result-panel");
  const next = page.getByRole("button", { name: "Next round" });
  const replay = page.getByRole("button", { name: "Replay match" });

  await expect(quickStart).toBeVisible();
  await expectNoPageOverflow(page);
  await capture(page, info, "01-setup");
  await tapInView(quickStart);
  await expect(selecting).toBeVisible();
  await expect(page.locator(".scoreboard")).toContainText("First to 3");

  for (let round = 1; round <= 9; round += 1) {
    await tapInView(power);
    await expect(result).toBeVisible();
    await expect(result).toContainText("You scored");
    await expectNoPageOverflow(page);
    if (round === 1) await capture(page, info, "02-round-result");
    if (await battle.getAttribute("data-phase") === "matchOver") break;
    await tapInView(next);
    await expect(selecting).toBeVisible();
  }

  await expect(battle).toHaveAttribute("data-phase", "matchOver");
  await expect(page.getByRole("region", { name: "Match result" })).toBeVisible();
  await capture(page, info, "03-match-end");
  await tapInView(replay);
  await expect(selecting).toBeVisible();
  await expect(battle).toHaveAttribute("data-phase", "selecting");
  await expectNoPageOverflow(page);
});
