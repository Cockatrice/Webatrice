import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';
import { tabTo } from '../../e2e/fixtures/keyboard';
import { acceptLastCommand, gameCommands, openHarness } from '../fixtures/harness';

const DECK_PATH = resolve(__dirname, '../../e2e/fixtures/decks/forest-60.cod');

test('a keyboard player can swap their deck for a file and say they are ready @smoke', async ({ page }) => {
  // Playwright only catches a file chooser that opens while something already listens for one.
  page.on('filechooser', () => undefined);
  await openHarness(page, { lobby: true });
  const lobby = page.getByTestId('game-lobby');
  const ready = lobby.getByRole('button', { name: 'Ready to start' });

  await tabTo(page, lobby.getByRole('button', { name: 'Unload deck' }));
  await page.keyboard.press('Enter');
  const choose = lobby.getByRole('button', { name: 'Choose .cod file' });
  await expect(choose).toBeVisible();
  await expect(page.locator('main')).toBeFocused();
  expect(await acceptLastCommand(page)).toEqual(['readyStart', { ready: false }]);

  await tabTo(page, choose);
  const picker = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  await (await picker).setFiles(DECK_PATH);
  await expect.poll(async () => (await gameCommands(page)).at(-1)).toBe('deckSelect');
  await expect(choose).toBeFocused();
  const [, chosen] = await acceptLastCommand(page);
  expect(chosen).toEqual({ deck: readFileSync(DECK_PATH, 'utf8') });

  // The button that had focus is gone, so the page takes it and Tab carries on to the deck's own buttons.
  await expect(choose).toBeHidden();
  await expect(page.locator('main')).toBeFocused();
  await expect(ready).toHaveAttribute('aria-pressed', 'false');
  await tabTo(page, ready, 15);
  await page.keyboard.press('Space');
  expect(await acceptLastCommand(page)).toEqual(['readyStart', { ready: true }]);
  await expect(ready).toHaveAttribute('aria-pressed', 'true');
  await expect(ready).toBeFocused();
});
