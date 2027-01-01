import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { gameCommands, openHarness, settle, startGame, type LayoutWindow } from '../fixtures/harness';

const ownBattlefield = (page: Page) => page.getByRole('listbox', { name: /^Alex's battlefield, \d+ cards$/ });
const chatInput = (page: Page) => page.getByRole('combobox', { name: 'Game chat message' });
const harness = (page: Page, run: 'resync' | 'nextTurn') => page.evaluate((name) => {
  const { layoutHarness } = window as LayoutWindow;
  if (name === 'resync') {
    layoutHarness.resync();
  } else {
    layoutHarness.setTurn(2, 3);
  }
}, run);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('a keyboard player lands on their battlefield when the game starts, and F6 leaves it @smoke', async ({ page }) => {
  await openHarness(page, { lobby: true });
  await page.keyboard.press('Tab');
  await page.getByRole('button', { name: /^Leave game/i }).focus();
  await startGame(page);

  const battlefield = ownBattlefield(page);
  await expect(battlefield).toBeFocused();
  await expect(battlefield).toHaveAccessibleDescription(/F6 moves on to the next control/);
  const focusEdge = () => battlefield.evaluate((el) => {
    const style = getComputedStyle(el.parentElement!, '::after');
    return [style.outlineStyle, style.outlineWidth, style.pointerEvents];
  });
  expect(await focusEdge()).toEqual(['dashed', '2px', 'none']);
  const seat = page.getByRole('region', { name: 'Alex\'s seat' });
  await expect(seat).toHaveAttribute('aria-current', 'true');
  expect(await seat.evaluate((el) => {
    const edge = getComputedStyle(el, '::after');
    return [edge.borderTopStyle, edge.borderTopWidth, edge.pointerEvents];
  })).toEqual(['solid', '2px', 'none']);
  expect(await battlefield.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.right - 1, rect.top + rect.height / 2));
  })).toBe(true);
  await harness(page, 'nextTurn');
  await expect(seat).not.toHaveAttribute('aria-current');
  await expect(battlefield).toBeFocused();
  expect(await focusEdge()).toEqual(['dashed', '2px', 'none']);
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.setTurn(1, 0));
  expect(await gameCommands(page)).toEqual([]);
  await expect(page.locator('[data-card][aria-selected="true"]')).toHaveCount(0);

  await page.keyboard.press('ArrowRight');
  await expect(battlefield.locator('[role="option"]:focus')).toHaveCount(1);
  expect((await focusEdge())[0]).toBe('none');
  await expect(page.locator('[data-card][aria-selected="true"]')).toHaveCount(0);
  await battlefield.focus();

  await page.keyboard.press('F6');
  await expect(battlefield.locator('[role="option"]:focus')).toHaveCount(1);
  await battlefield.focus();
  await page.keyboard.press('Shift+F6');
  await expect(battlefield).not.toBeFocused();
  expect(await page.evaluate(() => {
    const own = document.querySelector('[data-battlefield-owner="1"]')!;
    const active = document.activeElement!;
    return active !== document.body && active.compareDocumentPosition(own) === Node.DOCUMENT_POSITION_FOLLOWING;
  })).toBe(true);
  expect(await gameCommands(page)).toEqual([]);

  await battlefield.focus();
  await page.keyboard.press('Tab');
  await expect(battlefield).toBeFocused();
  expect(await gameCommands(page)).toEqual(['setActivePhase']);
});

test('F6 finds the board again after focus is lost', async ({ page }) => {
  await openHarness(page);
  await expect(ownBattlefield(page)).toBeFocused();
  const blur = () => page.evaluate(() => (document.activeElement as HTMLElement).blur());

  await blur();
  await page.keyboard.press('F6');
  await expect(ownBattlefield(page).locator('[role="option"]:focus')).toHaveCount(1);
  await blur();
  await page.keyboard.press('Shift+F6');
  expect(await page.evaluate(() => document.activeElement !== document.body
    && document.activeElement?.closest('[data-battlefield-owner="1"]') == null)).toBe(true);
  expect(await gameCommands(page)).toEqual([]);
});

test('opening a running game from its tab lands on the battlefield, and later updates leave focus alone', async ({ page }) => {
  await openHarness(page, { route: 'room' });
  const tab = page.getByRole('navigation', { name: 'Open tabs' }).getByRole('link', { name: /Commander/ });
  await tab.focus();
  await page.keyboard.press('Enter');
  await expect(ownBattlefield(page)).toBeFocused();
  expect(await gameCommands(page)).toEqual([]);

  const life = page.getByRole('spinbutton', { name: 'Alex\'s life' });
  await life.focus();
  await harness(page, 'resync');
  await harness(page, 'nextTurn');
  await settle(page);
  await expect(life).toBeFocused();

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await harness(page, 'resync');
  await settle(page);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});

for (const dock of ['open', 'collapsed'] as const) {
  test(`typing in lobby chat carries on in game chat with the dock ${dock}`, async ({ page }) => {
    await page.addInitScript((collapsed) => {
      window.localStorage.setItem('webatrice.gameDock', JSON.stringify({ collapsed, tab: 'log' }));
    }, dock === 'collapsed');
    await openHarness(page, { lobby: true });
    const lobbyInput = chatInput(page);
    await lobbyInput.focus();
    await page.keyboard.type('good luck');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.evaluate(() => {
      const { layoutHarness } = window as LayoutWindow;
      document.addEventListener('keydown', () => layoutHarness.startGame(), { once: true });
    });
    await page.keyboard.type(' m1 mm ');

    await expect(ownBattlefield(page)).toBeVisible();
    await expect(chatInput(page)).toBeFocused();
    await expect(chatInput(page)).toHaveValue('good lu m1 mm ck');
    expect(await gameCommands(page)).toEqual([]);
    await page.keyboard.press('Enter');
    expect(await gameCommands(page)).toEqual(['gameSay']);
    await expect(chatInput(page)).toHaveValue('');
  });
}

test('a spectator lands on the battlefield nearest them and sends nothing', async ({ page }) => {
  await openHarness(page, { as: 'spectator' });
  await expect(ownBattlefield(page)).toBeFocused();
  await page.keyboard.press('F6');
  await expect(ownBattlefield(page).locator('[role="option"]:focus')).toHaveCount(1);
  expect(await gameCommands(page)).toEqual([]);
});

test('the People page has its own title and no extra tab', async ({ page }) => {
  await openHarness(page, { route: 'people' });
  await expect(page).toHaveTitle('People · Webatrice');
  await expect(page.getByRole('navigation', { name: 'Open tabs' }).getByRole('link', { name: 'People' })).toHaveCount(0);
});
