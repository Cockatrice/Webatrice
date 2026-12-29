import { expect, test, type Page } from '@playwright/test';
import { openHarness, settle, type LayoutWindow } from '../fixtures/harness';

const SENTENCE = 'Scheduled maintenance of the whole tournament server ';

async function openNotice(page: Page, [width, height]: number[], titleLength: number) {
  await page.setViewportSize({ width, height });
  await openHarness(page, { route: 'home' });
  const title = SENTENCE.repeat(20).slice(0, titleLength).trim();
  await page.evaluate((text) => (window as LayoutWindow).layoutHarness.notice(
    text, 'Games are saved before the restart. '.repeat(12),
  ), title);
  const dialog = page.getByRole('dialog', { name: title });
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('button', { name: 'OK' })).toBeInViewport({ ratio: 1 });
  await settle(page);
  expect(await dialog.locator('[data-dialog-content]').evaluate((element) => element.clientHeight)).toBeGreaterThan(75);
  // How much title is still out of sight below, whichever part of the header scrolls.
  const hidden = () => dialog.locator('header, header div').evaluateAll((boxes) =>
    Math.max(...boxes.map((box) => box.scrollHeight - box.clientHeight - box.scrollTop)));
  return { dialog, hidden };
}

test('a long title is shown whole @smoke', async ({ page }) => {
  const { hidden } = await openNotice(page, [853, 533], 210);
  expect(await hidden()).toBeLessThan(2);
});

for (const [width, height] of [[853, 533], [320, 360]]) {
  test(`a title too long for a ${width}x${height} window can be read to its end with the keyboard @smoke`, async ({ page }) => {
    const { dialog, hidden } = await openNotice(page, [width, height], 624);
    expect(await hidden()).toBeGreaterThan(20);

    const close = dialog.getByRole('button', { name: 'Close' });
    await expect(dialog.getByRole('button', { name: 'OK' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    expect(await close.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe('none');
    await expect(async () => {
      await page.keyboard.press('PageDown');
      expect(await hidden()).toBeLessThan(2);
    }).toPass({ timeout: 10_000 });
    await expect(close).toBeInViewport({ ratio: 1 });
  });
}
