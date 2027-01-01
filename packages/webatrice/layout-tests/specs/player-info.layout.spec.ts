import { expect, test } from '@playwright/test';

import { gameCommands, openHarness, settle, type LayoutWindow } from '../fixtures/harness';

test('a compact seat keeps player controls, mana and zone counts in reach', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ colorScheme: 'light' });
  await openHarness(page);
  const own = page.getByRole('region', { name: 'Alex\'s seat' });
  const opponent = page.getByRole('region', { name: 'Kess\'s seat' });
  const life = own.getByRole('spinbutton', { name: 'Alex\'s life' });
  const menu = own.getByRole('button', { name: 'Alex\'s player menu' });
  const grave = opponent.getByRole('button', { name: /^Graveyard, 6 cards/ });
  await expect(opponent.getByRole('img', { name: 'Hand, 5 cards' })).toHaveText('Hand5');
  await expect(opponent.getByRole('img', { name: 'Library, 58 cards' })).toHaveText('Library58');
  await expect(grave).toBeInViewport({ ratio: 1 });
  await expect(opponent.getByRole('button', { name: /^Exile, 3 cards/ })).toBeInViewport({ ratio: 1 });
  const name = life.getByText('Alex', { exact: true });
  const value = life.getByText('38', { exact: true });
  const nameBox = (await name.boundingBox())!;
  const valueBox = (await value.boundingBox())!;
  expect(nameBox.x + nameBox.width).toBeLessThanOrEqual((await menu.boundingBox())!.x);
  expect(nameBox.y + nameBox.height).toBeLessThanOrEqual(valueBox.y);
  expect(valueBox.height).toBeGreaterThan(nameBox.height);

  const before = await grave.boundingBox();
  await life.focus();
  await page.keyboard.press('Tab');
  await expect(menu).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(own.getByRole('spinbutton', { name: 'White' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  const blue = own.getByRole('spinbutton', { name: 'Blue' });
  await expect(blue).toBeFocused();
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.setTurn(2, 3));
  await settle(page);
  await expect(opponent).toHaveAttribute('aria-current', 'true');
  await expect(blue).toBeFocused();
  expect(await grave.boundingBox()).toEqual(before);
  await grave.press('Enter');
  await expect(page.getByRole('menu', { name: 'Graveyard' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(grave).toBeFocused();
  expect(await gameCommands(page)).toEqual([]);
});
