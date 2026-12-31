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

test('wrapped filters give way to a whole game row when text and rows are larger', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 576 });
  await openHarness(page, { route: 'dashboard' });
  // The room reads the row height as it opens.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs-scale', '1.3');
    document.documentElement.style.setProperty('--row-h', '56px');
  });
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'More filters' }).click();
  const panel = page.getByRole('dialog', { name: 'More filters' });
  for (const name of [
    'Hide password-protected games', 'Hide games by ignored users', 'Hide buddies-only games', 'Hide open-decklist games',
  ]) {
    await panel.getByRole('checkbox', { name }).check();
  }
  await page.keyboard.press('Escape');

  const firstRow = page.locator('[role="row"][aria-rowindex="2"]');
  await expect(firstRow).toBeInViewport({ ratio: 0.99 });
  // Pressing a hidden control scrolls to it, so check the wheel reaches the last filter and the next games first.
  const clearAll = page.getByRole('button', { name: 'Clear all' });
  await expect(clearAll).not.toBeInViewport({ ratio: 0.99 });
  await page.getByRole('button', { name: /^Remove filter:/ }).first().hover();
  await page.mouse.wheel(0, 600);
  await expect(clearAll).toBeInViewport({ ratio: 0.99 });
  await expect(firstRow).toBeInViewport({ ratio: 0.99 });
  await firstRow.hover();
  await page.mouse.wheel(0, 600);
  await expect(firstRow).not.toBeInViewport();

  await clearAll.press('Enter');
  await expect(page.getByRole('button', { name: /^Remove filter:/ })).toHaveCount(0);
});
