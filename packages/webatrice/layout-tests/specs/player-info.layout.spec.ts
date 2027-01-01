import { expect, test, type Locator } from '@playwright/test';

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

async function expectLibraryFaceToFit(library: Locator) {
  const face = library.locator('.seat-card');
  const card = (await face.boundingBox())!;
  const pile = (await library.boundingBox())!;
  const count = (await library.locator(':scope > span').boundingBox())!;
  const title = (await face.getByText('Opt', { exact: true }).boundingBox())!;
  expect(card.width / card.height).toBeCloseTo(102 / 72, 1);
  expect(card.width).toBeGreaterThan((count.x - pile.x) * 0.85);
  expect(card.x).toBeGreaterThanOrEqual(pile.x);
  expect(card.x + card.width).toBeLessThanOrEqual(count.x + 0.5);
  expect(card.y).toBeGreaterThanOrEqual(pile.y);
  expect(card.y + card.height).toBeLessThanOrEqual(pile.y + pile.height);
  // The printed top edge is on the left after the card turns sideways.
  expect(title.x).toBeGreaterThanOrEqual(card.x);
  expect(title.x + title.width).toBeLessThan(card.x + card.width / 2);
  expect(title.y).toBeGreaterThanOrEqual(card.y);
  expect(title.y + title.height).toBeLessThanOrEqual(card.y + card.height);
}

test('a duel keeps the revealed library face and three-digit zone counts inside their piles', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page, { players: 2, previewMode: 'text' });
  const seat = page.getByRole('region', { name: 'DragonKnight\'s seat' });
  const library = seat.getByRole('img', { name: 'Library, 58 cards, top: Opt' });
  for (const [width, height] of [[1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => (window as LayoutWindow).layoutHarness.resync('revealed'));
    await settle(page);
    const scale = await seat.evaluate((el) => Number(el.closest('[data-card-scale]')!.getAttribute('data-card-scale')));
    expect(scale).toBeGreaterThanOrEqual(width === 1440 ? 0.7 : 0.9);
    for (const [zone, count] of [['Graveyard', '123'], ['Exile', '999']]) {
      const pile = seat.getByRole('button', { name: new RegExp(`^${zone}, ${count} cards`) });
      const box = (await pile.boundingBox())!;
      const icon = (await pile.locator('svg').boundingBox())!;
      const value = (await pile.getByText(count, { exact: true }).boundingBox())!;
      expect(icon.x).toBeGreaterThanOrEqual(box.x + 1);
      expect(icon.x + icon.width).toBeLessThanOrEqual(value.x);
      expect(value.x + value.width).toBeLessThanOrEqual(box.x + box.width - 1);
    }
    const target = (await library.boundingBox())!;
    await expectLibraryFaceToFit(library);
    await library.locator('.seat-card').hover();
    await settle(page);
    await expectLibraryFaceToFit(library);
    await expect(page.getByTestId('card-preview-pane')).toContainText('Opt');
    if (await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)) {
      const zoom = page.getByTestId('hover-card-zoom');
      await expect(zoom).toBeVisible();
      expect((await zoom.boundingBox())!.x).toBeGreaterThanOrEqual(target.x + target.width);
    }
    await page.mouse.down({ button: 'middle' });
    const big = page.getByTestId('big-card-preview');
    await expect(big).toBeVisible();
    expect((await big.boundingBox())!.x).toBeGreaterThanOrEqual(target.x + target.width);
    await page.mouse.up({ button: 'middle' });
    await expect(big).toHaveCount(0);

    await page.evaluate(() => (window as LayoutWindow).layoutHarness.resync('hidden'));
    const hidden = seat.getByRole('img', { name: 'Library, 58 cards' });
    await expect(hidden).toHaveText('Library58');
    await expect(hidden.locator('.seat-card, img')).toHaveCount(0);
    expect(await hidden.boundingBox()).toEqual(target);
    await page.mouse.move(0, 0);
  }
  expect(await gameCommands(page)).toEqual([]);
});

test('player names wrap without leaving one letter alone when the turn changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page);
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.resync('hidden'));
  for (const playerId of [1, 2]) {
    await page.evaluate((id) => (window as LayoutWindow).layoutHarness.setTurn(id, 3), playerId);
    await settle(page);
    for (const name of ['Alexandria', 'DragonKnight']) {
      const label = page.getByTitle(name, { exact: true });
      await expect(label).toHaveText(name);
      const lastLine = await label.evaluate((el) => {
        const text = el.lastChild as Text;
        const range = document.createRange();
        range.setStart(text, text.length - 2);
        range.setEnd(text, text.length);
        const lines = Array.from(range.getClientRects()).filter((rect) => rect.width > 0);
        return lines.length === 1 && lines[0].top + lines[0].height / 2 <= el.getBoundingClientRect().bottom;
      });
      expect(lastLine, name).toBe(true);
    }
  }
});
