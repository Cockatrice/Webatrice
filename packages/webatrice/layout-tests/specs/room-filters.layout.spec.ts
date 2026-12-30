import { expect, test } from '@playwright/test';
import { openHarness } from '../fixtures/harness';

test('wrapped filters leave a usable game row at 125% zoom on a 1280 × 720 screen', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 576 });
  await openHarness(page, { route: 'dashboard' });
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'More filters' }).click();
  const panel = page.getByRole('dialog', { name: 'More filters' });
  await panel.getByRole('textbox', { name: 'Created by' }).fill('Wren_MTG, AnotherHost, OneMoreHost');
  for (const name of [
    'Hide password-protected games', 'Hide games by ignored users', 'Hide buddies-only games',
    'Hide open-decklist games', 'Only games spectators can watch',
  ]) {
    await panel.getByRole('checkbox', { name }).check();
  }
  await page.keyboard.press('Escape');

  const row = page.getByRole('row').filter({ hasText: 'Commander night with Wren' });
  await expect(row).toBeInViewport({ ratio: 0.99 });
  await row.click();
  await expect(row).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Remove filter: Spectators can watch' }).press('Enter');
  await page.getByRole('button', { name: 'Clear all' }).press('Enter');
  await expect(page.getByRole('button', { name: /^Remove filter:/ })).toHaveCount(0);
});
