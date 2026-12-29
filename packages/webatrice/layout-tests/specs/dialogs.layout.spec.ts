import { expect, test } from '@playwright/test';
import { openHarness, settle, type LayoutWindow } from '../fixtures/harness';

for (const [width, height] of [[853, 533], [320, 360]]) {
  test(`a very long title leaves room for the message and buttons at ${width}x${height} @smoke`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHarness(page, { route: 'home' });
    await page.evaluate(() => (window as LayoutWindow).layoutHarness.notice(
      'Scheduled maintenance of the whole tournament server '.repeat(12), 'Games are saved before the restart. '.repeat(12),
    ));
    const dialog = page.getByRole('dialog', { name: /Scheduled maintenance/ });
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'OK' })).toBeInViewport({ ratio: 1 });
    await settle(page);

    const message = dialog.locator('[data-dialog-content]');
    expect(await message.evaluate((element) => element.clientHeight)).toBeGreaterThan(80);
    const title = dialog.getByRole('heading');
    expect(await title.evaluate((element) => {
      const box = element.parentElement!;
      box.scrollTop = box.scrollHeight;
      return element.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
    })).toBeLessThan(2);
  });
}
