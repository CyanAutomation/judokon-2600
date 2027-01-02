import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import type { PreviewScenario } from "../src/dev/pocket-arena/fixtures";
import { expectNoPageOverflow, expectTapTarget, tapInView } from "./support/mobile";

const screenshotDirectory = process.env.POCKET_PREVIEW_SCREENSHOT_DIR;
type StrongestCue = "star" | "border";

function sampleUrl(state: PreviewScenario, cue: StrongestCue): string {
  const query = new URLSearchParams({ capture: "1", state, cue });
  return `/pocket-preview.html?${query.toString()}`;
}

async function openSample(page: Page, state: PreviewScenario, width: number, height: number, cue: StrongestCue = "star"): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(sampleUrl(state, cue));
}

async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: "disabled", scale: "css" });
  await info.attach(name, { path, contentType: "image/png" });
  if (screenshotDirectory) {
    const directory = resolve(screenshotDirectory);
    await mkdir(directory, { recursive: true });
    await page.screenshot({ path: join(directory, `${name}.png`), animations: "disabled", scale: "css" });
  }
}

const viewportSamples = [
  { name: "quick-start-320x568", state: "quick-start", width: 320, height: 568 },
  { name: "quick-start-375x570", state: "quick-start", width: 375, height: 570 },
  { name: "battle-320x568", state: "battle", width: 320, height: 568 },
  { name: "battle-375x570", state: "battle", width: 375, height: 570 },
  { name: "battle-390x844", state: "battle", width: 390, height: 844 },
  { name: "battle-844x390", state: "battle", width: 844, height: 390 },
  { name: "battle-768x1024", state: "battle", width: 768, height: 1024 },
  { name: "quick-start-768x1024", state: "quick-start", width: 768, height: 1024 },
  { name: "quick-start-1365x900", state: "quick-start", width: 1365, height: 900 },
  { name: "battle-1365x900", state: "battle", width: 1365, height: 900 }
] as const;

for (const sample of viewportSamples) {
  test(`[P1] ${sample.name} uses the real container size`, async ({ page }, info) => {
    await openSample(page, sample.state, sample.width, sample.height);
    const stage = page.locator("#preview-stage");
    await expect(stage).toBeVisible();
    await expect(page.getByRole("heading", { name: sample.state === "battle" ? "Choose a stat" : "Quick Start" })).toBeVisible();
    await expect(page.locator(".pocket-screen")).toHaveAttribute("aria-labelledby", "screen-title");
    await expect(page.locator("#screen-title")).toHaveCount(1);
    await expect.poll(() => stage.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height), transform: getComputedStyle(element).transform };
    })).toEqual({ width: sample.width, height: sample.height, transform: "none" });
    if (sample.state === "battle") {
      for (const stat of ["power", "speed", "technique", "kumikata", "newaza"]) {
        await expectTapTarget(page.locator(`[data-stat="${stat}"]`));
      }
    }
    await capture(page, info, sample.name);
  });
}

test("[P1] comfortable portrait places every stat target in the lower thumb zone", async ({ page }) => {
  await openSample(page, "battle", 390, 844);
  for (const stat of ["power", "speed", "technique", "kumikata", "newaza"]) {
    await expectTapTarget(page.locator(`[data-stat="${stat}"]`));
  }
  const geometry = await page.locator(".pocket-stats .option-card:last-child").evaluate(element => {
    const last = element.getBoundingClientRect();
    const details = document.querySelector(".details-menu > summary")!.getBoundingClientRect();
    return { lastBottom: last.bottom, detailsTop: details.top, detailsBottom: details.bottom, viewportHeight: innerHeight };
  });
  expect(geometry.lastBottom).toBeGreaterThan(geometry.viewportHeight * 0.76);
  expect(geometry.lastBottom).toBeLessThan(geometry.viewportHeight - 72);
  expect(geometry.detailsTop).toBeGreaterThan(geometry.lastBottom);
  expect(geometry.detailsBottom).toBeLessThanOrEqual(geometry.viewportHeight);
});

const strongestCueSamples = [
  { name: "320x568", width: 320, height: 568, tapStat: "power", outcome: "Round won" },
  { name: "390x844", width: 390, height: 844, tapStat: "power", outcome: "Round won" },
  { name: "844x390", width: 844, height: 390, tapStat: "newaza", outcome: "Round won" }
] as const;

test("[P1] strongest stats share an accessible tied cue in star and border-only viewport samples", async ({ page }, info) => {
  for (const sample of strongestCueSamples) {
    await openSample(page, "battle", sample.width, sample.height, "star");
    const bestStats = ["power", "kumikata"];
    for (const stat of ["power", "speed", "technique", "kumikata", "newaza"]) {
      const choice = page.locator(`[data-stat="${stat}"]`);
      await expectTapTarget(choice);
      if (bestStats.includes(stat)) {
        await expect(choice).toHaveClass(/\bis-strongest\b/);
        const marker = choice.locator(".choice-marker--star svg");
        await expect(marker).toBeVisible();
        const markerGeometry = await marker.evaluate(element => {
          const icon = element.getBoundingClientRect();
          const tile = element.closest(".option-card")!.getBoundingClientRect();
          return {
            width: icon.width,
            height: icon.height,
            rightInset: tile.right - icon.right,
            topInset: icon.top - tile.top
          };
        });
        expect(markerGeometry.width).toBe(16);
        expect(markerGeometry.height).toBe(16);
        expect(markerGeometry.rightInset).toBeGreaterThanOrEqual(4);
        expect(markerGeometry.rightInset).toBeLessThanOrEqual(10);
        expect(markerGeometry.topInset).toBeGreaterThanOrEqual(4);
        expect(markerGeometry.topInset).toBeLessThanOrEqual(10);
        await expect(choice).toHaveAttribute("aria-pressed", "false");
        await expect(choice).toHaveAccessibleName(/Among your highest-rated stats/);
      } else {
        await expect(choice).not.toHaveClass(/\bis-strongest\b/);
        await expect(choice.locator(".choice-marker--star")).toHaveCount(0);
      }
    }
    await expect(page.locator(".pocket-stats .option-card.is-strongest")).toHaveCount(2);
    const starStyle = await page.locator('[data-stat="power"]').evaluate(element => {
      const style = getComputedStyle(element);
      return { borderStyle: style.borderStyle, borderWidth: style.borderTopWidth, background: style.backgroundColor, shadow: style.boxShadow };
    });
    expect(starStyle).toMatchObject({ borderStyle: "solid", borderWidth: "2px" });
    expect(starStyle.shadow).not.toBe("none");
    const starTileGeometry = await page.locator(".pocket-stats .option-card").evaluateAll(elements => elements.map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    }));
    await capture(page, info, `battle-${sample.name}-star-cue`);

    await openSample(page, "battle", sample.width, sample.height, "border");
    for (const stat of bestStats) {
      const choice = page.locator(`[data-stat="${stat}"]`);
      await expectTapTarget(choice);
      await expect(choice.locator(".choice-marker--star")).toHaveCount(0);
      await expect(choice).toHaveAccessibleName(/Among your highest-rated stats/);
    }
    const borderStyle = await page.locator('[data-stat="power"]').evaluate(element => {
      const style = getComputedStyle(element);
      return { borderStyle: style.borderStyle, borderWidth: style.borderTopWidth, background: style.backgroundColor, shadow: style.boxShadow };
    });
    expect(borderStyle).toMatchObject({ borderStyle: "solid", borderWidth: "2px" });
    expect(borderStyle.background).not.toBe(starStyle.background);
    expect(borderStyle.shadow).toBe("none");
    const borderTileGeometry = await page.locator(".pocket-stats .option-card").evaluateAll(elements => elements.map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    }));
    expect(borderTileGeometry).toEqual(starTileGeometry);
    await capture(page, info, `battle-${sample.name}-border-only-cue`);

    if (sample.width === 320) {
      await page.keyboard.press("Tab");
      const focused = page.locator('[data-stat="power"]');
      await expect(focused).toBeFocused();
      const outlineWidth = await focused.evaluate(element => Number.parseFloat(getComputedStyle(element).outlineWidth));
      expect(outlineWidth).toBeGreaterThan(0);
      await page.keyboard.press("Enter");
    } else {
      await tapInView(page.locator(`[data-stat="${sample.tapStat}"]`));
    }
    await expect(page.getByRole("heading", { name: sample.outcome })).toBeVisible();
  }

  await openSample(page, "pending", 375, 570);
  for (const stat of ["power", "kumikata"]) {
    const choice = page.locator(`[data-stat="${stat}"]`);
    await expect(choice).toHaveClass(/\bis-strongest\b/);
    await expect(choice.locator(".choice-marker--star svg")).toBeVisible();
    await expect(choice).toBeDisabled();
    await expect(choice).toHaveAttribute("aria-pressed", stat === "power" ? "true" : "false");
  }
});

test("[P1] short portrait and landscape keep primary actions visible without scrolling", async ({ page }) => {
  for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 570 }, { width: 844, height: 390 }]) {
    await openSample(page, "battle", viewport.width, viewport.height);
    await expectNoPageOverflow(page);
    await expectTapTarget(page.locator('[data-stat="power"]'));
    await tapInView(page.locator('[data-stat="power"]'));
    const next = page.getByRole("button", { name: "Next round" });
    await expectTapTarget(next);
    await tapInView(next);
    await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  }

  await openSample(page, "quick-start", 375, 570);
  await expectTapTarget(page.getByRole("button", { name: "Play now" }));
});

test("[P1] reduced-motion preference shortens the shared control transition", async ({ page }) => {
  await openSample(page, "battle", 390, 844);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const duration = await page.locator(".pocket-stats .option-card").first().evaluate(element => Number.parseFloat(getComputedStyle(element).transitionDuration));
  expect(duration).toBeLessThanOrEqual(0.00001);
});

test("[P1] 200% text can scroll naturally to the resolved primary action", async ({ page }) => {
  await openSample(page, "win", 390, 844);
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const stage = page.locator("#preview-stage");
  await expectNoPageOverflow(page);
  await expect.poll(() => stage.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
  await stage.evaluate(element => { element.scrollTop = element.scrollHeight; });
  const next = page.getByRole("button", { name: "Next round" });
  await expect(next).toBeVisible();
  await expectTapTarget(next);
});

test("[P1] Quick Start starts a synthetic match with one real touch", async ({ page }, info) => {
  const appRequests: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/") || url.hostname !== "127.0.0.1") appRequests.push(url.href);
  });
  await openSample(page, "quick-start", 390, 844);
  await expect(page.getByRole("radiogroup", { name: "Choose battle mode" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Classic Battle/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Champion Run/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Player XP preview" })).toContainText("1,280 XP");
  const play = page.getByRole("button", { name: "Play now" });
  await expectTapTarget(play);
  await capture(page, info, "quick-start-390x844");
  await tapInView(play);
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Match scoreboard" })).toContainText("FIRST TO 3");
  await expect(page.getByRole("group", { name: "Fighter identities" })).toContainText("Ryoko Tani");
  await expect(page.getByRole("group", { name: "Fighter identities" })).toContainText("Denis Vieru");
  await expect(page.getByText(/Opponent top two/)).toBeVisible();
  const storage = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage)
  }));
  expect(storage).toEqual({ local: [], session: [] });
  expect(appRequests).toEqual([]);
});

test("[P1] Quick Start mode and current settings stay editable before Play now", async ({ page }) => {
  await openSample(page, "quick-start", 390, 844);
  await page.locator(".settings-edit > summary").tap();
  await page.locator('input[name="preview-target"][value="5"]').check();
  await page.locator('label[for="preview-mode-champion"]').tap();
  await page.getByLabel("Division").selectOption("weight");
  await expect(page.locator(".settings-current")).toHaveText("Champion Run · First to 5 · -66 kg");
  const play = page.getByRole("button", { name: "Play now" });
  await expectTapTarget(play);
  await tapInView(play);
  await expect(page.getByRole("region", { name: "Match scoreboard" })).toContainText("FIRST TO 5");
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
});

const statScenarios = [
  { stat: "power", outcome: "Round won", values: [9, 6] },
  { stat: "speed", outcome: "Round lost", values: [7, 9] },
  { stat: "technique", outcome: "Round draw", values: [8, 8] },
  { stat: "kumikata", outcome: "Round won", values: [9, 8] },
  { stat: "newaza", outcome: "Round won", values: [5, 4] }
] as const;

for (const sample of statScenarios) {
  test(`[P1] ${sample.stat} remains hidden for the opponent until commitment, then resolves by the shared rule`, async ({ page }, info) => {
    await openSample(page, "battle", 390, 844);
    const choices = page.getByRole("group", { name: "Stat choices" });
    await expect(choices).toBeVisible();
    await page.locator(".details-menu > summary").tap();
    await page.locator(".pocket-fighter-details .fighter-card.opponent > summary").tap();
    await expect(page.getByText("??", { exact: true }).first()).toBeVisible();
    await page.locator(".details-menu > summary").tap();
    const selected = page.locator(`[data-stat="${sample.stat}"]`);
    await expectTapTarget(selected);
    const startScroll = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
    await tapInView(selected);
    await expect(page.getByRole("status").filter({ hasText: "Opponent is sizing you up" })).toBeVisible();
    for (const stat of ["power", "speed", "technique", "kumikata", "newaza"]) {
      await expect(page.locator(`[data-stat="${stat}"]`)).toBeDisabled();
    }
    await expect(page.getByRole("heading", { name: sample.outcome })).toBeVisible();
    const values = page.getByRole("region", { name: "Stat comparison" });
    await expect(values).toContainText(String(sample.values[0]));
    await expect(values).toContainText(String(sample.values[1]));
    const statLabel = { power: "Power", speed: "Speed", technique: "Technique", kumikata: "Kumi-kata", newaza: "Ne-waza" }[sample.stat];
    await expect(values).toContainText(statLabel);
    expect(await page.evaluate(() => ({ x: scrollX, y: scrollY }))).toEqual(startScroll);
    if (sample.stat === "power") await capture(page, info, "result-win-390x844");
    if (sample.stat === "speed") await capture(page, info, "result-loss-390x844");
    if (sample.stat === "technique") await capture(page, info, "result-draw-390x844");
    const next = page.getByRole("button", { name: "Next round" });
    await expectTapTarget(next);
    if (sample.stat === "power") {
      await tapInView(next);
      await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Match scoreboard" })).toContainText("ROUND 2");
      await expect(page.getByRole("region", { name: "Match scoreboard" }).locator(".pocket-score")).toContainText("2");
      await expect(page.getByRole("region", { name: "Match scoreboard" }).locator(".pocket-score")).toContainText("1");
    }
  });
}

test("[P1] completed match explains sample XP and replay starts a fresh synthetic battle", async ({ page }, info) => {
  await openSample(page, "complete", 390, 844);
  await expect(page.getByRole("heading", { name: "Match complete" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Match scoreboard" }).locator(".pocket-score")).toContainText("3");
  await expect(page.getByRole("region", { name: "Match scoreboard" }).locator(".pocket-score")).toContainText("1");
  await expect(page.getByRole("region", { name: "XP takeaway" })).toContainText("+180 XP");
  await expect(page.getByRole("region", { name: "XP takeaway" })).toContainText("Display-only");
  await capture(page, info, "match-complete-390x844");
  const replay = page.getByRole("button", { name: "Replay match" });
  await expectTapTarget(replay);
  await tapInView(replay);
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Match scoreboard" }).locator(".pocket-score")).toContainText("0");
  const storage = await page.evaluate(() => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage) }));
  expect(storage).toEqual({ local: [], session: [] });
});

test("[P1] pending, error, notification, long names, help, sound, quit, and keyboard work in synthetic states", async ({ page }, info) => {
  await openSample(page, "loading", 390, 844);
  await expect(page.getByRole("status")).toContainText("Preparing the synthetic matchup");
  await expect(page.getByRole("button", { name: "Play now" })).toBeDisabled();
  await capture(page, info, "loading-390x844");

  await openSample(page, "pending", 375, 570);
  await expect(page.getByRole("status").filter({ hasText: "Opponent is sizing you up" })).toBeVisible();
  await capture(page, info, "pending-375x570");
  for (const stat of ["power", "speed", "technique", "kumikata", "newaza"]) {
    await expect(page.locator(`[data-stat="${stat}"]`)).toBeDisabled();
  }
  await page.locator(".details-menu > summary").tap();
  await page.locator(".pocket-fighter-details .fighter-card.opponent > summary").tap();
  await expect(page.getByText("??", { exact: true }).first()).toBeVisible();
  await page.locator(".details-menu > summary").tap();

  await openSample(page, "error", 390, 844);
  await expect(page.getByRole("alert")).toContainText("Sample matchup unavailable");
  await capture(page, info, "error-390x844");
  await tapInView(page.getByRole("button", { name: "Retry sample" }));
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();

  await openSample(page, "notice", 320, 568);
  await expect(page.getByRole("status").filter({ hasText: "Sample notification" })).toBeVisible();
  await capture(page, info, "notification-320x568");
  for (const stat of ["power", "speed", "technique", "kumikata", "newaza"]) {
    await expectTapTarget(page.locator(`[data-stat="${stat}"]`));
  }

  await openSample(page, "long-names", 390, 844);
  await expect(page.getByRole("group", { name: "Fighter identities" })).toContainText("Alexandria Catherine Williams-Suzuki");
  await expect(page.getByRole("group", { name: "Fighter identities" })).toContainText("Giulia Cristina dos Santos Pereira");
  await capture(page, info, "battle-long-names-390x844");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

  await openSample(page, "battle", 390, 844);
  await page.keyboard.press("3");
  await expect(page.getByRole("heading", { name: "Round draw" })).toBeVisible();
  await page.locator(".details-menu > summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".details-menu")).toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  await expect(page.locator(".details-menu")).not.toHaveAttribute("open", "");
  await expect(page.locator(".details-menu > summary")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.locator("#preview-stage").evaluate(element => { element.scrollTop = element.scrollHeight; });
  const sound = page.getByRole("button", { name: "Sound: Off" });
  await tapInView(sound);
  await expect(page.getByRole("button", { name: "Sound: On" })).toHaveAttribute("aria-pressed", "true");
  await tapInView(page.getByRole("button", { name: "Quit to Quick Start" }));
  await expect(page.getByRole("heading", { name: "Quick Start" })).toBeVisible();
});

test("[P1] preview controls resize real containers and expose synthetic states only", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const unsafeRuntimeState = "notice&cue=border" as unknown as PreviewScenario;
  await page.goto(sampleUrl(unsafeRuntimeState, "star"));
  const stage = page.locator("#preview-stage");
  await expect(stage).toHaveAttribute("data-strongest-cue", "star");
  await expect(page.getByRole("heading", { name: "Quick Start" })).toBeVisible();
  await page.goto("/pocket-preview.html");
  await expect(page.getByText(/Synthetic only · no storage, API, or XP writes/)).toBeVisible();
  await page.getByRole("button", { name: "Phone" }).click();
  await expect.poll(() => stage.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [Math.round(rect.width), Math.round(rect.height)];
  })).toEqual([390, 844]);
  await page.locator("#preview-orientation").click();
  await expect.poll(() => stage.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [Math.round(rect.width), Math.round(rect.height)];
  })).toEqual([844, 390]);
  await page.getByRole("button", { name: "Tablet" }).click();
  await expect.poll(() => stage.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [Math.round(rect.width), Math.round(rect.height)];
  })).toEqual([768, 1024]);
  await page.getByRole("button", { name: "Desktop" }).click();
  await expect.poll(() => stage.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [Math.round(rect.width), Math.round(rect.height)];
  })).toEqual([1280, 900]);
  await page.getByLabel("Synthetic sample state").selectOption("battle");
  await page.locator(".details-menu > summary").click();
  await page.locator(".detail-disclosure > summary").first().click();
  const historyRounds = page.locator(".preview-history li");
  await expect(historyRounds).toHaveCount(2);
  for (const round of await historyRounds.all()) {
    await expect(round).toContainText("Denis Vieru");
    await expect(round).not.toContainText("Mikaela Shiffrin");
  }
  await page.locator(".details-menu > summary").click();
  const strongestCue = page.getByLabel("Top-stat cue");
  await expect(strongestCue).toHaveValue("star");
  await strongestCue.selectOption("border");
  await expect(stage).toHaveAttribute("data-strongest-cue", "border");
  await expect(page.locator('[data-stat="power"] .choice-marker--star')).toHaveCount(0);
  await strongestCue.selectOption("star");
  await expect(page.locator('[data-stat="power"] .choice-marker--star svg')).toBeVisible();
  await page.getByLabel("Synthetic sample state").selectOption("complete");
  await expect(page.getByRole("heading", { name: "Match complete" })).toBeVisible();
  await page.getByRole("button", { name: "Auto" }).click();
  await page.setViewportSize({ width: 390, height: 570 });
  await expect.poll(() => stage.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return rect.width <= innerWidth && rect.height <= innerHeight;
  })).toBe(true);
  await expect(page.locator("#preview-stage")).toHaveAttribute("data-density", "compact");
});
