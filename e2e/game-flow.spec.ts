import { expect, test, type Page } from "@playwright/test";
import { mockBudokonDraw } from "./support/budokon";
import { capture, expectNoPageOverflow } from "./support/mobile";

test("[REQ-KEYBOARD-008] character shortcuts require gameplay focus through the next round", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.goto("/");

  const classic = page.locator("#mode-classic");
  const champion = page.locator("#mode-champion");
  const playNow = page.getByRole("button", { name: "Play now" });
  await expect(classic).toBeChecked();

  await page.keyboard.press("h");
  await expect(classic).toBeChecked();

  await page.locator(".footer-settings > summary").focus();
  await page.keyboard.press("h");
  await expect(classic).toBeChecked();

  await classic.focus();
  await page.keyboard.press("h");
  await expect(champion).toBeChecked();

  await playNow.click();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  const game = page.locator("#game");
  await expect(game).toBeFocused();

  await page.keyboard.press("1");
  await expect(page.locator(".result-panel")).toBeVisible();
  const next = page.getByRole("button", { name: "Next round" });
  await expect(next).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.locator(".battle-layout")).toHaveAttribute("data-phase", "selecting");
  await expect(game).toBeFocused();
});

test("[REQ-UI-010] replay seed modal contains focus and closes with Escape", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Game settings", { exact: true }).click();
  const seedButton = page.getByRole("button", { name: /Replay seed/ });
  await seedButton.click();

  const dialog = page.getByRole("dialog", { name: "Set a replay seed" });
  const seedInput = dialog.getByRole("textbox", { name: "Replay seed" });
  await expect(dialog).toBeVisible();
  await expect(seedInput).toBeFocused();

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: /Use seed/ })).toBeFocused();
  await page.keyboard.press("Tab");
  const focusRemainsInModalScope = await dialog.evaluate(element =>
    element === document.activeElement
      || element.contains(document.activeElement)
      || document.activeElement === document.body
  );
  expect(focusRemainsInModalScope).toBe(true);
  if (await page.evaluate(() => document.activeElement === document.body)) {
    await page.keyboard.press("Tab");
  }
  await expect(seedInput).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(dialog).not.toBeVisible();
  await expect(seedButton).toBeFocused();

  await seedButton.click();
  await dialog.getByRole("textbox", { name: "Replay seed" }).fill("enter-seed");
  await page.keyboard.press("Enter");
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Replay seed: enter-seed" })).toBeFocused();
});

test("[REQ-UI-010] replay seed cancel and save restore focus to Game settings", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Game settings", { exact: true }).click();
  const seedButton = page.getByRole("button", { name: /Replay seed/ });

  await seedButton.click();
  const dialog = page.getByRole("dialog", { name: "Set a replay seed" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(seedButton).toBeFocused();

  await seedButton.click();
  await dialog.getByRole("textbox", { name: "Replay seed" }).fill("browser-seed");
  await dialog.getByRole("button", { name: /Use seed/ }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Replay seed: browser-seed" })).toBeFocused();
});

test("[REQ-UI-037] respects reduced motion and retains state-color transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const reducedMotionStyles = await page.evaluate(() => {
    const panel = document.createElement("section");
    panel.className = "result-panel";
    const control = document.createElement("button");
    control.className = "control";
    document.body.append(panel, control);
    const result = {
      animationName: getComputedStyle(panel).animationName,
      transitionProperty: getComputedStyle(control).transitionProperty
    };
    panel.remove();
    control.remove();
    return result;
  });
  expect(reducedMotionStyles.animationName).toBe("none");
  expect(reducedMotionStyles.transitionProperty).toContain("background-color");
  await expect(page.locator('meta[name="text-scale"]')).toHaveAttribute("content", "scale");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  const standardMotionName = await page.evaluate(() => {
    const panel = document.createElement("section");
    panel.className = "result-panel";
    document.body.append(panel);
    const animationName = getComputedStyle(panel).animationName;
    panel.remove();
    return animationName;
  });
  expect(standardMotionName).toBe("outcome-arrive");

  await page.setViewportSize({ width: 320, height: 720 });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  const setupHasHorizontalOverflow = await page.locator(".app-scroll").evaluate(element => element.scrollWidth > element.clientWidth + 1);
  expect(setupHasHorizontalOverflow).toBe(false);
});

async function startClassicAbsoluteMatch(page: Page, length: "Quick" | "Long" = "Quick") {
  await page.getByText("Classic Battle", { exact: true }).click();
  await page.locator("#continue-setup").click();
  await page.getByText("Absolute", { exact: true }).click();
  await page.locator("#continue-setup").click();
  await page.getByText(length, { exact: true }).click();
  await page.locator("#start").click();
}

test("[REQ-GAME-024] player XP survives reload, separates match identity from replay seed, and resets locally", async ({ page }, info) => {
  await mockBudokonDraw(page);
  const assessmentBodies: string[] = [];
  await page.route("**/api/tactical-assessment", async route => {
    assessmentBodies.push(route.request().postData() ?? "");
    await route.fulfill({ status: 503, json: {} });
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Player progress" })).toContainText("0 XP");
  await page.getByRole("button", { name: "Play now" }).click();
  const firstMatch = await page.evaluate(() => JSON.parse(sessionStorage.getItem("judokon.activeMatch.v1") ?? "null"));

  for (let round = 0; round < 9; round += 1) {
    await page.locator('[data-stat="power"]').click();
    await expect(page.locator(".result-panel")).toBeVisible();
    if (await page.locator(".battle-layout").getAttribute("data-phase") === "matchOver") break;
    await page.locator("#next").click();
    await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  }

  await expect(page.locator(".battle-layout")).toHaveAttribute("data-phase", "matchOver");
  await expect(page.getByRole("region", { name: "Player XP reward" })).toContainText("Match XP");
  await page.getByRole("button", { name: "Replay match" }).focus();
  await capture(page, info, "player-xp-match-end");
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoPageOverflow(page);
  await capture(page, info, "player-xp-match-end-mobile");
  await page.setViewportSize({ width: 1280, height: 720 });
  const totalBeforeReload = await page.locator(".player-xp-takeaway").textContent();
  await page.reload();
  await expect(page.locator(".battle-layout")).toHaveAttribute("data-phase", "matchOver");
  await expect(page.locator(".player-xp-takeaway")).toHaveText(totalBeforeReload ?? "");

  await page.getByRole("button", { name: "Replay match" }).click();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  const replayMatch = await page.evaluate(() => JSON.parse(sessionStorage.getItem("judokon.activeMatch.v1") ?? "null"));
  expect(replayMatch.matchId).not.toBe(firstMatch.matchId);
  expect(replayMatch.activeSeed).toBe(firstMatch.activeSeed);
  await capture(page, info, "player-xp-replay");
  await expect.poll(() => page.evaluate(() => {
    const profile = Object.keys(localStorage).find(key => key.startsWith("judokon.playerProgression.match.v1:"));
    return profile ? localStorage.getItem(profile) : null;
  })).not.toBeNull();

  await page.getByRole("button", { name: "Quit match" }).click();
  await expect(page.getByRole("region", { name: "Player progress" })).toContainText("Completed matches1");
  await expect(page.locator(".player-progress")).toContainText("XP");
  await page.getByRole("button", { name: "Dismiss" }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await capture(page, info, "player-xp-setup-record-desktop");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("region", { name: "Player progress" })).toBeVisible();
  await capture(page, info, "player-xp-setup-record-mobile");

  await page.getByText("Game settings", { exact: true }).click();
  await page.getByRole("button", { name: "Reset player progress" }).click();
  const resetDialog = page.getByRole("dialog", { name: "Reset player progress?" });
  await expect(resetDialog).toBeVisible();
  await capture(page, info, "player-xp-reset-confirmation-mobile");
  await resetDialog.getByRole("button", { name: "Reset progress" }).click();
  await expect(page.getByRole("region", { name: "Player progress" })).toContainText("0 XP");
  await expect(page.getByRole("region", { name: "Player progress" })).toContainText("Completed matches0");

  const storageAfterReset = await page.evaluate(() => ({
    gameMode: localStorage.getItem("judokon.gameMode"),
    records: Object.keys(localStorage).filter(key => key.startsWith("judokon.playerProgression.match.v1:"))
  }));
  expect(storageAfterReset.gameMode).toBe("classic");
  expect(storageAfterReset.records).toEqual([]);
  expect(assessmentBodies.join(" ")).not.toMatch(/profile|matchId|replaySeed|localStorage|hiddenOpponent/i);
});

test("[REQ-UI-022] player can reach stat choices that fit at mobile and desktop widths", async ({ page }) => {
  await mockBudokonDraw(page);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Choose game mode" })).toBeVisible();

  await startClassicAbsoluteMatch(page);

  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  await expect(page.locator('[data-stat="power"]')).toBeVisible();

  const layout = page.locator(".battle-layout");
  const primary = page.locator(".battle-primary");
  const desktopLayoutWidth = await layout.evaluate(element => element.getBoundingClientRect().width);
  const desktopPrimaryWidth = await primary.evaluate(element => element.getBoundingClientRect().width);
  expect(desktopPrimaryWidth).toBeGreaterThan(desktopLayoutWidth * .95);
  await expect(page.locator("details.match-details")).toHaveAttribute("open", "");
  const desktopCardTops = await page.locator(".stats .option-card").evaluateAll(buttons =>
    buttons.map(button => Math.round(button.getBoundingClientRect().top))
  );
  expect(new Set(desktopCardTops).size).toBe(1);

  for (const width of [360, 560, 700, 900, 980, 1280, 1600]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(page.locator("details.match-details")).toHaveJSProperty("open", width > 700);
    const overflowingChoices = await page.locator(".stats .option-card").evaluateAll((buttons) =>
      buttons
        .filter((button) => button.scrollWidth > button.clientWidth + 1)
        .map((button) => button.textContent?.trim())
    );
    expect(overflowingChoices, `stat choice text should fit at ${width}px`).toEqual([]);
  }
});

test("[REQ-UI-025] component grids respond to their available width", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await startClassicAbsoluteMatch(page);
  await page.locator(".match-details").evaluate((details: HTMLDetailsElement) => { details.open = true; });

  for (const [width, expectedStatsColumns, expectedScoreColumns, expectedFighterColumns] of [
    [560, 4, 2, 1],
    [700, 5, 3, 2],
  ]) {
    await page.setViewportSize({ width, height: 720 });
    const columns = await page.evaluate(() => {
      const countColumns = (selector: string) => getComputedStyle(document.querySelector(selector)!).gridTemplateColumns.trim().split(/\s+/).length;
      return {
        stats: countColumns(".stats"),
        scoreboard: countColumns(".scoreboard"),
        fighters: countColumns(".fighter-pair"),
      };
    });
    expect(columns.stats, `stat choice columns at ${width}px`).toBe(expectedStatsColumns);
    expect(columns.scoreboard, `scoreboard columns at ${width}px`).toBe(expectedScoreColumns);
    expect(columns.fighters, `fighter card columns at ${width}px`).toBe(expectedFighterColumns);
  }
});

test("[REQ-UI-003] round result keeps the comparison and next action in view on desktop and mobile", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await startClassicAbsoluteMatch(page);

  await page.locator('[data-stat="power"]').click();
  await expect(page.locator("#next")).toBeVisible();
  await expect(page.locator(".result-panel")).toContainText("You scored");
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.id)).toBe("next");

  const appScroll = page.locator(".app-scroll");
  await expect(appScroll).toHaveCount(1);
  const desktopAction = await page.locator("#next").evaluate((button) => {
    const rect = button.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom };
  });
  const desktopScrollTop = await appScroll.evaluate((element) => element.scrollTop);
  expect(desktopAction.top).toBeGreaterThanOrEqual(0);
  expect(desktopAction.bottom).toBeLessThanOrEqual(720);
  expect(desktopScrollTop).toBe(0);

  await page.locator("#next").click();
  await page.setViewportSize({ width: 360, height: 720 });
  await page.locator('[data-stat="speed"]').click();
  await expect(page.locator("#next")).toBeVisible();
  await expect(page.locator(".result-panel")).toContainText("You scored");

  await expect(appScroll).toHaveCount(1);
  const mobileAction = await page.locator("#next").evaluate((button) => {
    const rect = button.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom };
  });
  const mobileScrollTop = await appScroll.evaluate((element) => element.scrollTop);
  expect(mobileAction.top).toBeGreaterThanOrEqual(0);
  expect(mobileAction.bottom).toBeLessThanOrEqual(720);
  expect(mobileScrollTop).toBe(0);
});

test("[REQ-UI-020] match actions stay clear of the mobile notification dock", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await startClassicAbsoluteMatch(page);
  await page.locator('[data-stat="power"]').click();
  await expect(page.locator("#next")).toBeVisible();

  for (const { width, height } of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>("#notifications")!;
      const bar = host.querySelector<HTMLElement>(".snackbar")!;
      bar.hidden = false;
      host.querySelector<HTMLElement>(".snackbar-message")!.textContent = "Match quit. Use Undo to resume.";
      const undo = host.querySelector<HTMLButtonElement>("[data-action]")!;
      undo.textContent = "Undo";
      undo.hidden = false;
    });

    const snackbar = page.locator(".snackbar");
    const undo = page.locator(".snackbar [data-action]");
    const dismiss = page.locator(".snackbar [data-dismiss]");
    const next = page.locator("#next");
    const quit = page.locator("#quit");
    await expect(snackbar).toContainText("Match quit. Use Undo to resume.");
    await expect(undo).toBeVisible();
    await expect(dismiss).toBeVisible();
    await expect(next).toBeVisible();
    await expect(quit).toBeVisible();
    await expect(snackbar).toHaveCSS("transform", "none");

    const bounds = await page.evaluate(() => {
      const rect = (selector: string) => {
        const { top, right, bottom, left } = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
        return { top, right, bottom, left };
      };
      return {
        snackbar: rect(".snackbar"),
        notificationDock: rect("#notifications"),
        actionDock: rect(".match-action-dock"),
        buttons: ["[data-action]", "[data-dismiss]"].map(selector => rect(`#notifications ${selector}`)),
        matchActions: ["#next", "#quit"].map(selector => rect(selector)),
        viewportHeight: window.innerHeight
      };
    });
    for (const [index, button] of [...bounds.buttons, ...bounds.matchActions].entries()) {
      expect(button.top).toBeGreaterThanOrEqual(0);
      expect(button.bottom, `button ${index} at ${width}x${height}: ${JSON.stringify(bounds)}`).toBeLessThanOrEqual(height);
      expect(button.right).toBeLessThanOrEqual(width);
    }
    for (const button of bounds.buttons) {
      expect(button.top).toBeGreaterThanOrEqual(bounds.snackbar.top);
      expect(button.bottom).toBeLessThanOrEqual(bounds.snackbar.bottom);
    }
    for (const button of bounds.matchActions) {
      const overlapsSnackbar = button.left < bounds.snackbar.right && button.right > bounds.snackbar.left &&
        button.top < bounds.snackbar.bottom && button.bottom > bounds.snackbar.top;
      expect(overlapsSnackbar).toBe(false);
    }
    await undo.click({ trial: true });
    await dismiss.click({ trial: true });
    await next.click({ trial: true });
    await quit.click({ trial: true });
  }
});

test("[REQ-UI-021] safe-area insets are reserved at the outer app edges", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.addStyleTag({ content: ":root { --safe-area-top: 47px; --safe-area-right: 16px; --safe-area-bottom: 34px; --safe-area-left: 16px; }" });

  const sectionPadding = async () => page.evaluate(() => {
    const padding = (selector: string) => {
      const style = getComputedStyle(document.querySelector<HTMLElement>(selector)!);
      return { top: style.paddingTop, right: style.paddingRight, bottom: style.paddingBottom, left: style.paddingLeft };
    };
    return {
      header: padding("header"),
      main: padding("main"),
      footer: padding("footer"),
      actionDock: padding(".action-dock"),
      notificationDock: padding("#notifications")
    };
  });

  await expect.poll(async () => (await sectionPadding()).header.top).toBe("59px");
  let padding = await sectionPadding();
  expect(padding.header.bottom).toBe("12px");
  expect(padding.header.right).toBe("28px");
  expect(padding.header.left).toBe("28px");
  expect(padding.main.top).toBe("12px");
  expect(padding.main.bottom).toBe("12px");
  expect(padding.main.right).toBe("28px");
  expect(padding.main.left).toBe("28px");
  expect(padding.footer.top).toBe("12px");
  expect(padding.footer.bottom).toBe("12px");
  expect(padding.footer.right).toBe("28px");
  expect(padding.footer.left).toBe("28px");
  expect(padding.actionDock.bottom).toBe("34px");

  await page.locator(".snackbar").evaluate((bar: HTMLElement) => { bar.hidden = false; });
  padding = await sectionPadding();
  expect(padding.footer.bottom).toBe("12px");
  expect(padding.actionDock.bottom).toBe("0px");
  expect(padding.notificationDock.bottom).toBe("42px");
  expect(padding.notificationDock.right).toBe("28px");
  expect(padding.notificationDock.left).toBe("28px");
});

test("[REQ-UI-022] mobile controls use dark native styling and manipulation gestures", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const styles = await page.evaluate(() => ({
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
    textSizeAdjust: getComputedStyle(document.documentElement).textSizeAdjust,
    tapHighlight: getComputedStyle(document.documentElement).webkitTapHighlightColor,
    buttonTouchAction: getComputedStyle(document.querySelector<HTMLElement>("#quick-start")!).touchAction,
    choiceTouchAction: getComputedStyle(document.querySelector<HTMLElement>(".choice-card")!).touchAction,
    summaryTouchAction: getComputedStyle(document.querySelector<HTMLElement>("summary")!).touchAction
  }));

  expect(styles.colorScheme).toBe("dark");
  expect(styles.textSizeAdjust).toBe("100%");
  expect(styles.tapHighlight).toBe("rgba(0, 0, 0, 0)");
  expect(styles.buttonTouchAction).toBe("manipulation");
  expect(styles.choiceTouchAction).toBe("manipulation");
  expect(styles.summaryTouchAction).toBe("manipulation");
});

test("[REQ-UI-023] touch targets stay large and the narrow match layout fits 320px", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.getByText("Classic Battle", { exact: true }).click();
  await page.locator("#continue-setup").click();
  await page.locator(".footer-settings").evaluate((details: HTMLDetailsElement) => { details.open = true; });
  await page.setViewportSize({ width: 320, height: 640 });

  const notificationDuration = page.locator("#notice-duration");
  const notificationDurationHasTouchTarget = await notificationDuration.evaluate(element => element.classList.contains("touch-target"));
  const notificationDurationHeight = await notificationDuration.evaluate(element => element.getBoundingClientRect().height);
  const setupEditHeight = await page.locator(".setup-change").evaluate(element => element.getBoundingClientRect().height);
  const footerHintHeight = await page.locator(".footer-hint").evaluate(element => element.getBoundingClientRect().height);
  await page.locator(".footer-settings").evaluate((details: HTMLDetailsElement) => { details.open = false; });

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByText("Absolute", { exact: true }).click();
  await page.locator("#continue-setup").click();
  await page.getByText("Quick", { exact: true }).click();
  await page.locator("#start").click();
  await page.locator('[data-stat="power"]').click();
  await expect(page.locator("#next")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });

  const mobileLayout = await page.evaluate(() => {
    const rectHeight = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect().height;
    const buttonLabels = Array.from(document.querySelectorAll<HTMLElement>(".game-actions > button > span:first-child"), label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      return range.getClientRects().length;
    });
    return {
      utilityHeight: rectHeight(".game-actions .utility-button"),
      actionHeights: Array.from(document.querySelectorAll<HTMLElement>(".game-actions > button"), button => button.getBoundingClientRect().height),
      summaryHeights: Array.from(document.querySelectorAll<HTMLElement>("summary"), summary => summary.getBoundingClientRect().height),
      rarityFontSize: getComputedStyle(document.querySelector<HTMLElement>(".fighter-summary .rarity")!).fontSize,
      rarityOverflows: (() => {
        const rarity = document.querySelector<HTMLElement>(".fighter-summary .rarity")!;
        return rarity.scrollWidth > rarity.clientWidth;
      })(),
      buttonLabels,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      viewportWidth: window.innerWidth
    };
  });

  expect(notificationDurationHasTouchTarget).toBe(true);
  expect(notificationDurationHeight).toBeGreaterThanOrEqual(44);
  expect(setupEditHeight).toBeGreaterThanOrEqual(44);
  expect(footerHintHeight).toBeGreaterThanOrEqual(44);
  expect(mobileLayout.utilityHeight).toBeGreaterThanOrEqual(44);
  expect(mobileLayout.actionHeights.every(height => height >= 44)).toBe(true);
  expect(mobileLayout.summaryHeights.every(height => height >= 44)).toBe(true);
  expect(Number.parseFloat(mobileLayout.rarityFontSize)).toBeGreaterThanOrEqual(12);
  expect(mobileLayout.rarityOverflows).toBe(false);
  expect(mobileLayout.buttonLabels, JSON.stringify(mobileLayout)).toEqual([1, 1, 1]);
  expect(mobileLayout.documentWidth).toBeLessThanOrEqual(mobileLayout.viewportWidth);
  expect(mobileLayout.bodyWidth).toBeLessThanOrEqual(mobileLayout.viewportWidth);
});

test("[REQ-UI-024] forced-colors mode distinguishes earned and active states", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.getByText("Classic Battle", { exact: true }).click();
  await page.locator("#continue-setup").click();
  await page.emulateMedia({ forcedColors: "active" });

  const progressColors = await page.evaluate(() => {
    const color = (selector: string) => {
      const segment = document.querySelector<HTMLElement>(selector)!;
      const style = getComputedStyle(segment);
      return { background: style.backgroundColor, border: style.borderColor, adjustment: style.forcedColorAdjust };
    };
    return {
      empty: color(".setup-progress-segment:not(.is-complete):not(.is-current)"),
      complete: color(".setup-progress-segment.is-complete"),
      current: color(".setup-progress-segment.is-current")
    };
  });
  expect(progressColors.complete.background).not.toBe(progressColors.empty.background);
  expect(progressColors.current.background).not.toBe(progressColors.empty.background);
  expect(progressColors.complete.border).not.toBe(progressColors.empty.border);
  expect(progressColors.current.border).not.toBe(progressColors.empty.border);
  expect(progressColors.empty.adjustment).toBe("none");

  await page.getByText("Absolute", { exact: true }).click();
  await page.locator("#continue-setup").click();
  await page.getByText("Quick", { exact: true }).click();
  await page.locator("#start").click();
  await page.locator('[data-stat="power"]').click();
  await expect(page.locator("#next")).toBeVisible();

  const scoreColors = await page.evaluate(() => {
    const earned = document.querySelector<HTMLElement>(".score-pip.earned")!;
    const empty = document.querySelector<HTMLElement>(".score-pip:not(.earned)")!;
    return {
      earnedBackground: getComputedStyle(earned).backgroundColor,
      emptyBackground: getComputedStyle(empty).backgroundColor,
      earnedBorder: getComputedStyle(earned).borderColor,
      emptyBorder: getComputedStyle(empty).borderColor,
      adjustment: getComputedStyle(earned).forcedColorAdjust
    };
  });
  expect(scoreColors.earnedBackground).not.toBe(scoreColors.emptyBackground);
  expect(scoreColors.earnedBorder).not.toBe(scoreColors.emptyBorder);
  expect(scoreColors.adjustment).toBe("none");
});

test("[REQ-GAME-023] summary and Quit keys keep native actions; Undo restores the match", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await startClassicAbsoluteMatch(page);
  await page.locator('[data-stat="power"]').click();

  const history = page.locator("details.match-history");
  const historySummary = history.locator("summary");
  await historySummary.focus();
  await expect(historySummary).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(history).toHaveAttribute("open", "");
  await expect(page.locator("#next")).toBeVisible();

  await page.locator("#quit").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Undo quit" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Choose game mode" })).toBeVisible();
  await page.screenshot({ path: "docs/assets/review/quit-undo-desktop.png", fullPage: true });

  await page.setViewportSize({ width: 360, height: 720 });
  await page.screenshot({ path: "docs/assets/review/quit-undo-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Undo quit" }).click();
  await expect(page.locator(".result-panel")).toBeVisible();
  await expect(page.locator("#next")).toBeVisible();
});

test("[REQ-UI-025] Play now opens the default match and its glossary and history are useful", async ({ page }) => {
  await mockBudokonDraw(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Choose game mode" })).toBeVisible();
  await expect(page.locator("#intro-title")).toHaveText("Step into the judoka circuit.");
  await expect(page.locator("#intro-title br")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Play now" })).toBeVisible();
  await page.screenshot({ path: "docs/assets/review/quick-start-desktop.png", fullPage: true });

  await page.setViewportSize({ width: 360, height: 720 });
  await page.screenshot({ path: "docs/assets/review/quick-start-mobile.png", fullPage: true });
  const drawResponse = page.waitForResponse(response =>
    response.url() === "https://budokon.scheimann.workers.dev/v1/draw" && response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Play now" }).click();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
  const { judoka: drawn } = await (await drawResponse).json() as {
    judoka: { firstname: string; surname: string; stats: Record<string, number> }[];
  };
  const [firstPlayer, firstOpponent, secondPlayer, secondOpponent] = drawn;
  await expect(page.locator(".scoreboard")).toContainText("First to 3");
  const sound = page.locator("#sound-enabled");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await sound.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#sound-enabled")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(page.locator("#sound-enabled")).toHaveAttribute("aria-pressed", "false");

  const glossary = page.locator("details.stat-glossary");
  await glossary.locator("summary").click();
  await expect(glossary).toContainText("Grip fighting");
  await expect(glossary).toContainText("Ground work");

  await page.locator('[data-stat="power"]').click();
  const history = page.locator("details.match-history");
  await history.locator("summary").click();
  await expect(history).toHaveAttribute("open", "");
  const row = history.locator("li").first();
  await expect(row).toContainText(`${firstOpponent!.firstname} ${firstOpponent!.surname}`);
  await expect(row).toContainText(`You ${firstPlayer!.stats.power} · Opponent ${firstOpponent!.stats.power}`);

  await page.setViewportSize({ width: 1280, height: 720 });
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "docs/assets/review/round-history-desktop.png" });

  await page.locator("#next").click();
  await page.locator('[data-stat="speed"]').click();
  await page.setViewportSize({ width: 360, height: 720 });
  const updatedHistory = page.locator("details.match-history");
  await updatedHistory.locator("summary").click();
  await expect(updatedHistory).toHaveAttribute("open", "");
  await expect(updatedHistory).toHaveAttribute("open", "");
  const secondRow = updatedHistory.locator("li").nth(1);
  await expect(secondRow).toContainText(`${secondOpponent!.firstname} ${secondOpponent!.surname}`);
  await expect(secondRow).toContainText(`You ${secondPlayer!.stats.speed} · Opponent ${secondOpponent!.stats.speed}`);
  await expect(secondRow).toContainText("DRAW");
  const scrollWidth = await updatedHistory.locator("ol").evaluate(element => element.scrollWidth);
  const clientWidth = await updatedHistory.locator("ol").evaluate(element => element.clientWidth);
  expect(scrollWidth).toBeGreaterThan(clientWidth);
  await updatedHistory.locator("ol").evaluate(element => { element.scrollLeft = element.scrollWidth; });
  const scrollLeft = await updatedHistory.locator("ol").evaluate(element => element.scrollLeft);
  expect(scrollLeft).toBeGreaterThan(0);
});

test("[REQ-PWA-029] production registers the service worker and keeps the app shell available offline", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByRole("group", { name: "Choose game mode" })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.active?.state;
  })).toBe("activated");
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("group", { name: "Choose game mode" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Play now" })).toBeVisible();
  await page.getByText("Game settings", { exact: true }).click();
  const notificationDuration = page.getByLabel("Notification duration");
  await expect(notificationDuration).toBeVisible();
  await notificationDuration.selectOption("long");
  await expect(notificationDuration).toHaveValue("long");

  await context.setOffline(false);
  for (const path of [
    "/site.webmanifest",
    "/favicon.svg",
    "/icon-192.png",
    "/icon-512.png",
    "/icon-512-maskable.png",
    "/apple-touch-icon.png"
  ]) {
    const response = await page.request.get(new URL(path, page.url()).toString());
    expect(response.status(), `${path} should be served`).toBe(200);
  }
});

test("[REQ-UI-030] an offline match draw explains how to reconnect and can be retried", async ({ page, context }) => {
  let catalogueAvailable = false;
  await mockBudokonDraw(page, { shouldAbort: () => !catalogueAvailable });

  await page.goto("/");
  await expect(page.getByRole("group", { name: "Choose game mode" })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.getByRole("button", { name: "Play now" }).click();
  await expect(page.locator(".intro-status")).toContainText("You're offline. Reconnect to start a match.");
  await expect(page.locator("[data-game-status]")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator("[data-game-status]")).toHaveText(">> You're offline. Reconnect to start a match.");

  catalogueAvailable = true;
  await context.setOffline(false);
  await expect(page.locator(".intro-status")).toContainText("You're back online. You can retry your match.");
  await expect(page.locator("[data-game-status]")).toHaveText(">> You're back online. You can retry your match.");
  await page.getByRole("button", { name: "Play now" }).click();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
});

test("a temporary Budokon outage lets Quick Start succeed on retry", async ({ page }) => {
  await mockBudokonDraw(page, {
    scenarios: [{ kind: "response", status: 503, body: "temporarily unavailable" }]
  });
  await page.goto("/");

  const quickStart = page.getByRole("button", { name: "Play now" });
  await quickStart.click();
  await expect(page.locator(".intro-status")).toContainText("temporarily unavailable (HTTP 503)");
  await expect(quickStart).toBeEnabled();

  await quickStart.click();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
});

test("a delayed Budokon response keeps setup responsive without duplicating the draw", async ({ page }) => {
  let drawRequests = 0;
  page.on("request", request => {
    if (request.url() === "https://budokon.scheimann.workers.dev/v1/draw" && request.method() === "POST") {
      drawRequests += 1;
    }
  });
  await mockBudokonDraw(page, { scenarios: [{ kind: "delay", delayMs: 250 }] });
  await page.goto("/");

  const quickStart = page.getByRole("button", { name: "Play now" });
  await quickStart.click();
  await expect(page.locator(".intro-status")).toContainText("Putting your matchup together");
  await quickStart.click();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();

  expect(drawRequests).toBe(1);
});

test("a malformed successful Budokon response does not poison a retry", async ({ page }) => {
  await mockBudokonDraw(page, {
    scenarios: [{ kind: "response", status: 200, body: "{ malformed response" }]
  });
  await page.goto("/");

  const quickStart = page.getByRole("button", { name: "Play now" });
  await quickStart.click();
  await expect(page.locator(".intro-status")).toContainText("Budokon API returned an invalid response");

  await quickStart.click();
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();
});

test("a failed buffer refill preserves the match and recovers on the next-round retry", async ({ page }) => {
  await mockBudokonDraw(page, {
    scenarios: [
      null,
      { kind: "response", status: 503, body: "temporarily unavailable" }
    ]
  });
  await page.goto("/");
  await startClassicAbsoluteMatch(page, "Long");
  await expect(page.getByRole("heading", { name: "Choose a stat" })).toBeVisible();

  for (let round = 0; round < 3; round += 1) {
    await page.locator('[data-stat="power"]').click();
    await expect(page.locator("#next")).toBeVisible();
    if (round < 2) {
      await page.locator("#next").click();
    }
  }

  const previousScore = await page.locator(".scoreboard").getAttribute("aria-label");
  const retryResponse = page.waitForResponse(response =>
    response.url() === "https://budokon.scheimann.workers.dev/v1/draw" && response.request().method() === "POST"
  );
  await page.locator("#next").click();
  await expect(page.locator("#status")).toContainText("temporarily unavailable (HTTP 503)");
  await expect(page.locator(".scoreboard")).toHaveAttribute("aria-label", previousScore!);
  await expect(page.locator("#next")).toBeEnabled();

  const recoveryResponse = page.waitForResponse(response =>
    response.url() === "https://budokon.scheimann.workers.dev/v1/draw" && response.request().method() === "POST"
  );
  await page.locator("#next").click();
  await Promise.all([retryResponse, recoveryResponse]);
  await expect(page.locator("[data-game-status]")).not.toContainText("temporarily unavailable");
  await expect(page.locator(".battle-layout")).toHaveAttribute("data-phase", "selecting");
});

test("[REQ-PWA-032] Game settings trigger the available install prompt by keyboard", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    Object.assign(window, { pwaPromptCalled: false });
    const event = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted"; platform: string }>;
    };
    event.prompt = async () => {
      (window as typeof window & { pwaPromptCalled: boolean }).pwaPromptCalled = true;
    };
    event.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });
    window.dispatchEvent(event);
  });

  await page.getByText("Game settings", { exact: true }).click();
  const installButton = page.getByRole("button", { name: "Install app" });
  await expect(installButton).toBeVisible();
  await installButton.focus();
  await page.keyboard.press("Enter");

  await expect.poll(() => page.evaluate(() => (window as typeof window & { pwaPromptCalled: boolean }).pwaPromptCalled)).toBe(true);
  await expect(page.getByRole("button", { name: "Install app" })).toHaveCount(0);
  await expect.poll(() => page.locator(".footer-settings > summary").evaluate(summary => document.activeElement === summary)).toBe(true);
});
