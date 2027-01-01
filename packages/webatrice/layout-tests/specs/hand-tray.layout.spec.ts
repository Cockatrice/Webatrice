import { expect, test } from '@playwright/test';
import { openHarness, settle } from '../fixtures/harness';

// Keep Chromium's non-overlay scrollbar so it takes space from the hand.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('the narrow hand tray keeps menus, translated labels and shortcuts inside their controls', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'de'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await openHarness(page, { players: 2 });
  const tray = page.getByTestId('board-tray');
  await expect(tray.getByText('Enttappen', { exact: true })).toBeVisible();
  const actions = tray.locator('[data-tray-action]');
  await expect(actions).toHaveCount(6);
  for (const width of [1024, 900]) {
    await page.setViewportSize({ width, height: 768 });
    await settle(page);
    const hand = tray.getByRole('listbox');
    const title = hand.getByText('Cultivate', { exact: true });
    await expect(title).toBeInViewport({ ratio: 1 });
    const header = tray.locator('header');
    expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(header.getByRole('button')).toHaveCount(3);
    for (const action of await actions.all()) {
      const [label, keys] = await action.locator('span').evaluateAll((spans) => spans.map((span) => {
        const text = document.createRange();
        text.selectNodeContents(span);
        return text.getBoundingClientRect().toJSON();
      }));
      const box = (await action.boundingBox())!;
      expect(label.left).toBeCloseTo(keys.left, 0);
      expect(label.right).toBeLessThanOrEqual(box.x + box.width);
      expect(keys.bottom).toBeLessThanOrEqual(box.y + box.height + 1);
    }
    const sideboard = tray.getByText('Sideboard', { exact: true });
    expect(await sideboard.evaluate((el) => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
  }
});
