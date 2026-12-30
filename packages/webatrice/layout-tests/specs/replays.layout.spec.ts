import { expect, test, type Page } from '@playwright/test';

import { openHarness, settle } from '../fixtures/harness';

const openMatch = async (page: Page, language: string, width: number) => {
  await page.setViewportSize({ width, height: 720 });
  await page.addInitScript((lng) => window.localStorage.setItem('i18nextLng', lng), language);
  await openHarness(page, { route: 'replays' });
  await page.getByTestId('replay-item-match:1').click();
  const heading = page.getByRole('heading', { name: 'Pod night' });
  const header = heading.locator('xpath=../..');
  // Seven: keep, share, download, save, export and the two that delete.
  await expect(header.getByRole('button')).toHaveCount(7);
  await settle(page);
  return { heading, header };
};

for (const language of ['de', 'en_US', 'es', 'fr', 'it', 'nl', 'pt_BR']) {
  test(`every button of a replay is within reach at 1280px in ${language}${language === 'de' ? ' @smoke' : ''}`, async ({ page }) => {
    const { heading, header } = await openMatch(page, language, 1280);
    for (const button of await header.getByRole('button').all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    const box = (await header.boundingBox())!;
    const rights = await header.getByRole('button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().right));
    expect(Math.max(...rights)).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(await heading.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

    // A server-only game has two fewer actions. They used to squeeze the date row into three lines.
    const game = page.getByRole('tab', { name: 'Game 2' });
    await game.press('Enter');
    await expect(game).toBeFocused();
    await expect(header.getByRole('button')).toHaveCount(5);
    const details = heading.locator('xpath=following-sibling::span');
    await expect(details.locator(':scope > span').first()).toContainText(/\d+:\d{2}/);
    expect(await details.evaluate((el) => el.scrollWidth <= el.clientWidth
      && el.scrollHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)))).toBe(true);
  });
}

test('the buttons stay beside the title where there is room', async ({ page }) => {
  const { heading, header } = await openMatch(page, 'en_US', 1920);
  const title = (await heading.boundingBox())!;
  const tops = await header.getByRole('button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
  expect(Math.max(...tops)).toBeLessThan(title.y + title.height);
});
