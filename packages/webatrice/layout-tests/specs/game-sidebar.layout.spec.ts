import { expect, test, type Locator, type Page } from '@playwright/test';

import { gameCommands, openHarness, settle, startGame } from '../fixtures/harness';

const dockLayout = (page: Page) => page.getByTestId('right-panel').evaluate((dock) =>
  ['[role="tablist"]', '[role="log"]', 'form', ':scope > :last-child'].map((selector) => {
    const { top, height } = dock.querySelector(selector)!.getBoundingClientRect();
    return [top, height];
  }));

/** Answers card lookups after the harness's own stub, so call it once the harness is open. */
async function answerCards(page: Page, details: (name: string) => object) {
  const card = (name: string) => ({ id: name, name, type_line: 'Sorcery', ...details(name) });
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
      : card(url.searchParams.get('exact') ?? url.pathname.split('/').at(-1)!);
    return route.fulfill({ json, headers });
  });
}

/** Goes back with keys alone. F6 leaves cards and the battlefield, where Tab changes the phase. */
async function walkBackTo(page: Page, target: Locator) {
  for (let i = 0; i < 30 && !await target.evaluate((el) => el === document.activeElement); i++) {
    const onBoard = await page.evaluate(() => document.activeElement!.closest('[data-battlefield-owner], [data-card-id]') != null);
    await page.keyboard.press(onBoard ? 'Shift+F6' : 'Shift+Tab');
  }
  await expect(target).toBeFocused();
}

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
  await answerCards(page, (name) => ({
    ...(name === 'Cultivate' && { type_line: 'Battle' }),
    oracle_text: 'Draw a card. Then discard a card.\n'.repeat(15),
  }));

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

for (const input of ['keyboard', 'mouse'] as const) {
  test(`Tab and Shift+Tab stay in Card info after a related card and Back by ${input}`, { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openHarness(page, { lobby: true, players: 2, busyStack: true, previewMode: 'text' });
    const source = input === 'keyboard' ? 'Opt' : 'Cultivate';
    await answerCards(page, (name) => ({
      oracle_text: 'Draw a card. Then discard a card.\n'.repeat(15),
      ...(name === source && { all_parts: [{ id: 'Sapling', name: 'Sapling', component: 'token' }] }),
    }));
    await startGame(page);
    const pane = page.getByTestId('card-preview-pane');
    const description = pane.getByRole('group', { name: 'Description' });
    const related = description.getByRole('button', { name: 'Sapling' });
    const back = description.getByRole('button', { name: `Back to ${source}` });
    const press = async (button: Locator) => {
      await expect(button).toBeAttached();
      if (input === 'mouse') {
        await button.click();
      } else {
        await page.keyboard.press('Shift+Enter');
        await walkBackTo(page, button);
        await page.keyboard.press('Enter');
      }
    };

    if (input === 'mouse') {
      await page.getByTestId('board-tray').getByRole('option', { name: source }).hover();
    } else {
      await walkBackTo(page, page.locator('.turn-stack').getByRole('button', { name: source }));
    }
    for (const key of ['Tab', 'Shift+Tab']) {
      for (const [button, next] of [[related, back], [back, related]]) {
        await press(button);
        await expect(next).toBeAttached();
        await settle(page);
        const landed = await description.evaluate((el) => ({ focused: el === document.activeElement, scrollTop: el.scrollTop }));
        await page.keyboard.press(key);
        expect(await gameCommands(page), `${key} after the press`).toEqual([]);
        expect(landed).toEqual({ focused: true, scrollTop: 0 });
        await expect(key === 'Tab' ? next : pane.getByRole('radio', { name: 'Both' })).toBeFocused();
      }
      for (const button of [related, back]) {
        await press(button);
        await page.keyboard.press(key);
        expect(await gameCommands(page), `${key} straight after the press`).toEqual([]);
      }
    }
  });
}

test('Tab and Shift+Tab stay in Card info when the pointer changes the preview', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { lobby: true, players: 2, busyStack: true, previewMode: 'text' });
  await answerCards(page, (name) => ({
    ...(name === 'Cultivate' && { all_parts: [{ id: 'Sapling', name: 'Sapling', component: 'token' }] }),
  }));
  await startGame(page);
  const pane = page.getByTestId('card-preview-pane');
  const description = pane.getByRole('group', { name: 'Description' });
  const related = description.getByRole('button', { name: 'Sapling' });
  const back = description.getByRole('button', { name: 'Back to Cultivate' });
  const hand = (name: string) => page.getByTestId('board-tray').getByRole('option', { name });
  const focus = async (target: Locator) => {
    await hand('Cultivate').hover();
    await expect(related).toBeAttached();
    await page.keyboard.press('Shift+Enter');
    await walkBackTo(page, related);
    if (target === back) {
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await expect(back).toBeFocused();
    }
  };
  const anotherCard = () => hand('Farseek').hover();
  // A card on the turn bar's stack stops being previewed when the pointer leaves it.
  const nothing = async () => {
    await page.locator('.turn-stack').getByRole('button', { name: 'Opt' }).hover();
    await page.getByTestId('game-log').hover();
  };
  for (const key of ['Tab', 'Shift+Tab']) {
    for (const [target, preview, home] of [
      [related, anotherCard, description],
      [back, anotherCard, description],
      [related, nothing, pane.getByRole('radio', { name: 'Description' })],
    ] as const) {
      await focus(target);
      await preview();
      await expect(target).toBeHidden();
      await settle(page);
      const landed = await home.evaluate((el) => el === document.activeElement);
      await page.keyboard.press(key);
      expect(await gameCommands(page), key).toEqual([]);
      expect(landed).toBe(true);
    }
  }
  // Clicking the battlefield still makes Tab the next phase. Clicking a card on it never moves focus.
  await focus(related);
  const battlefield = page.getByRole('listbox', { name: /^Alex's battlefield/ });
  const { width, height } = (await battlefield.boundingBox())!;
  await battlefield.click({ position: { x: width - 30, y: height - 12 } });
  await expect(battlefield).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await gameCommands(page)).toEqual(['setActivePhase']);
});
