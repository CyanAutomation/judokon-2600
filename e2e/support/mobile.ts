import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

export async function expectTapTarget(target: Locator): Promise<void> {
  await expect(target).toBeEnabled();
  // Locator.tap() can scroll a control into view. Check geometry and hit testing
  // first so the test cannot conceal a clipped control or an overlapping dock.
  await expect.poll(() => target.evaluate((element) => {
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    const hitPoints = [top + 3, top + height / 2, bottom - 3];
    return {
      inViewport: left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1,
      unobstructed: hitPoints.every(y => element.contains(document.elementFromPoint(left + width / 2, y))),
      touchSize: width >= 44 && height >= 44
    };
  }), { message: "The player should be able to see and tap the whole control without auto-scrolling" })
    .toEqual({ inViewport: true, unobstructed: true, touchSize: true });
}

export async function tapInView(target: Locator): Promise<void> {
  await expectTapTarget(target);
  await target.tap();
}

export async function capture(page: Page, info: TestInfo, name: string): Promise<void> {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: "disabled" });
  await info.attach(name, { path, contentType: "image/png" });
}

export async function expectNoPageOverflow(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() =>
    Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth + 1
  )).toBe(true);
}
