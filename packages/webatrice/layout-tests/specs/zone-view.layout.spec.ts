import { expect, test } from '@playwright/test';
import { gameCommands, openHarness } from '../fixtures/harness';

test('a double-click in a graveyard plays the selection once', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page, { players: 2 });
  await page.getByTestId('board-tray').getByRole('button', { name: /graveyard/i }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'View graveyard', exact: true }).click();
  const view = page.getByRole('dialog', { name: /graveyard/i });
  const ponder = view.getByRole('option', { name: 'Ponder' });
  const brainstorm = view.getByRole('option', { name: 'Brainstorm' });
  await ponder.click();
  await brainstorm.click({ modifiers: ['Control'] });
  await expect(view.getByRole('listbox').getByRole('option', { selected: true })).toHaveCount(2);
  expect(await gameCommands(page)).toEqual([]);

  await ponder.dblclick({ modifiers: ['Shift'] });
  await expect(ponder).toHaveCount(0);
  await expect(brainstorm).toHaveCount(0);
  expect(await gameCommands(page)).toEqual(['moveCard', 'moveCard']);
});
