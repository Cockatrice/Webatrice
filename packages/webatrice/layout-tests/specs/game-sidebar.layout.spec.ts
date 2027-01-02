import { expect, test, type Page } from '@playwright/test';

import { openHarness, settle, startGame } from '../fixtures/harness';

const dockLayout = (page: Page) => page.getByTestId('right-panel').evaluate((dock) =>
  ['[role="tablist"]', '[role="log"]', 'form', ':scope > :last-child'].map((selector) => {
    const { top, height } = dock.querySelector(selector)!.getBoundingClientRect();
    return [top, height];
  }));

test('previewing and clearing a card leaves the log in place at 720p', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page);
  const pane = page.getByTestId('card-preview-pane');
  const hand = page.getByTestId('board-tray').getByRole('option').first();
  const log = page.getByTestId('game-log').getByRole('log');
  for (const name of ['Image', 'Description', 'Both']) {
    await pane.getByRole('radio', { name }).click();
    await expect(pane.getByText('Hover a card to preview it here')).toBeVisible();
    const empty = await dockLayout(page);
    await hand.focus();
    await expect(pane.getByText('Hover a card to preview it here')).toBeHidden();
    await settle(page);
    expect.soft(await dockLayout(page), name).toEqual(empty);
    expect.soft((await log.boundingBox())!.height, name).toBeGreaterThanOrEqual(135);
    await log.focus();
    await expect(pane.getByText('Hover a card to preview it here')).toBeVisible();
    expect.soft(await dockLayout(page), name).toEqual(empty);
  }
});

test('Italian preview modes keep each word intact in a 240px dock', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('i18nextLng', 'it');
    localStorage.setItem('webatrice.gameSidebarWidth', '240');
  });
  await page.setViewportSize({ width: 1024, height: 720 });
  await openHarness(page, { as: 'spectator' });
  await expect(page.getByRole('separator')).toHaveAttribute('aria-valuenow', '240');
  const modes = page.getByTestId('card-preview-pane').getByRole('radio');
  await expect(modes).toHaveText(['Immagine', 'Descrizione', 'Entrambi']);
  // A word can break across lines without increasing the button's scroll width.
  const broken = await modes.evaluateAll((buttons) => buttons.filter((button) => {
    const word = document.createRange();
    word.selectNodeContents(button);
    const text = word.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    return word.getClientRects().length !== 1 || text.left < box.left || text.right > box.right;
  }).map((button) => button.textContent));
  expect(broken).toEqual([]);
  for (const mode of await modes.all()) {
    const target = (await mode.boundingBox())!;
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(24);
  }
});

test('a sideways card fits the narrowest dock and a new description starts at the top', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  // Answer the board's initial batch too, so the preview never queues behind individual retries.
  await openHarness(page, { lobby: true, players: 2 });
  const card = (name: string) => ({
    id: name,
    name,
    type_line: name === 'Cultivate' ? 'Battle' : 'Sorcery',
    oracle_text: 'Draw a card. Then discard a card.\n'.repeat(15),
  });
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST',
    'access-control-allow-headers': 'content-type',
  };
  await page.route('https://api.scryfall.com/cards/**', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('format') === 'image') {
      return route.fallback();
    }
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers });
    }
    const json = url.pathname.endsWith('/collection')
      ? { data: route.request().postDataJSON().identifiers.map(({ name }: { name: string }) => card(name)) }
      : card(url.searchParams.get('exact') ?? '');
    return route.fulfill({ json, headers });
  });

  await startGame(page);
  await page.getByRole('separator', { name: 'Resize sidebar' }).press('End');
  const pane = page.getByTestId('card-preview-pane');
  const hand = page.getByTestId('board-tray').getByRole('option');
  await hand.first().hover();
  await page.mouse.move(2, 2);
  const sideways = pane.locator('[data-sideways]');
  await expect(sideways).toBeVisible();
  const image = (await sideways.boundingBox())!;
  const frame = (await pane.boundingBox())!;
  expect.soft(image.x).toBeGreaterThanOrEqual(frame.x);
  expect.soft(image.x + image.width).toBeLessThanOrEqual(frame.x + frame.width);
  expect.soft(image.width / image.height).toBeCloseTo(7 / 5, 1);

  await pane.getByRole('radio', { name: 'Both' }).click();
  const description = pane.getByRole('group', { name: 'Description' });
  await expect(description.getByText(/Draw a card/).first()).toBeAttached();
  await description.press('End');
  await expect(description).toBeFocused();
  await expect.poll(() => description.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
  await hand.nth(1).focus();
  await expect(description.getByText('Swords to Plowshares', { exact: true })).toBeVisible();
  await expect.poll(() => description.evaluate((el) => el.scrollTop)).toBe(0);
});
