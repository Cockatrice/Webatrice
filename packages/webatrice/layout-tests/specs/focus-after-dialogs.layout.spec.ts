import { expect, test, type Locator, type Page } from '@playwright/test';
import { gameCommands, openHarness, settle, startGame, type LayoutWindow } from '../fixtures/harness';

const ownBattlefield = (page: Page) => page.getByRole('listbox', { name: /^Alex's battlefield, \d+ cards$/ });
const scrollPositions = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('*')].map((element) => element.scrollTop + element.scrollLeft).filter(Boolean));

async function showNotice(page: Page) {
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.notice('Restart soon', 'Games are saved first.'));
  const ok = page.getByRole('dialog', { name: 'Restart soon' }).getByRole('button', { name: 'OK' });
  await expect(ok).toBeFocused();
  return ok;
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

for (const how of ['keyboard', 'mouse'] as const) {
  const close = (page: Page, ok: Locator) => (how === 'keyboard' ? page.keyboard.press('Enter') : ok.click());

  test(`a notice open when the game starts, closed by ${how}, leaves focus on the battlefield @smoke`, async ({ page }) => {
    await openHarness(page, { lobby: true });
    await page.getByRole('button', { name: /^Leave game/i }).focus();
    const ok = await showNotice(page);
    await startGame(page);
    await expect(ok).toBeFocused();
    const before = await scrollPositions(page);

    await close(page, ok);
    await expect(ownBattlefield(page)).toBeFocused();
    expect(await scrollPositions(page)).toEqual(before);
    expect(await gameCommands(page)).toEqual([]);
    await page.keyboard.press('F6');
    await expect(ownBattlefield(page).locator('[role="option"]:focus')).toHaveCount(1);
  });

  test(`a notice closed by ${how} during a game returns focus to what had it`, async ({ page }) => {
    await openHarness(page);
    for (const held of [
      page.getByRole('spinbutton', { name: 'Alex\'s life' }),
      page.getByRole('combobox', { name: 'Game chat message' }),
    ]) {
      await held.focus();
      await close(page, await showNotice(page));
      await expect(held).toBeFocused();
      await settle(page);
      await expect(held).toBeFocused();
    }
  });
}

test('clicking an empty part of the page leaves focus alone when the game changes afterwards', async ({ page }) => {
  await openHarness(page);
  await page.getByRole('combobox', { name: 'Game chat message' }).focus();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.resync());
  await settle(page);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
});
