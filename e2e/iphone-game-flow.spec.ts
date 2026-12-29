import { expect, test } from "@playwright/test";
import { mockBudokonDraw } from "./support/budokon";

import { capture, expectNoPageOverflow, tapInView } from "./support/mobile";

test("[REQ-UI-038] an iPhone player can finish a Quick match, review XP, and replay by touch", async ({ page, browserName, hasTouch }, info) => {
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

  const quickStart = page.getByRole("button", { name: "Play now" });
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
  const firstMatch = await page.evaluate(() => JSON.parse(sessionStorage.getItem("judokon.activeMatch.v1") ?? "null"));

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
  await expect(page.getByRole("region", { name: "Player XP reward" })).toContainText("Match XP");
  await capture(page, info, "03-match-end");
  await capture(page, info, "04-player-xp");
  await tapInView(replay);
  await expect(selecting).toBeVisible();
  await expect(battle).toHaveAttribute("data-phase", "selecting");
  const replayMatch = await page.evaluate(() => JSON.parse(sessionStorage.getItem("judokon.activeMatch.v1") ?? "null"));
  expect(replayMatch.matchId).not.toBe(firstMatch.matchId);
  expect(replayMatch.activeSeed).toBe(firstMatch.activeSeed);
  await expectNoPageOverflow(page);
  await tapInView(page.getByRole("button", { name: "Quit match" }));
  await expect(page.getByRole("region", { name: "Player progress" })).toContainText("Completed matches1");
  await capture(page, info, "05-player-record");
});
