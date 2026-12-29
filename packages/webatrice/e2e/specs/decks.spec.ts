import { expect, test } from '../fixtures/test';

import { registerAndReachRooms } from '../fixtures/flows';
import { navRailLink } from '../pages';

test('deck folders, undo/redo and autosave round-trip through Servatrice', async ({ page }) => {
  test.setTimeout(120_000);
  await registerAndReachRooms(page);

  await navRailLink(page, 'Decks').click();
  await expect(page.getByRole('heading', { level: 1, name: 'My Decks' })).toBeVisible();

  const folders = page.getByRole('navigation', { name: 'Private decks' });
  const tournament = folders.getByRole('button', { name: /^Tournament/ });
  await folders.getByRole('button', { name: 'New folder' }).click();
  await page.getByRole('textbox', { name: 'Name of new folder:' }).fill('Tournament');
  await page.getByRole('button', { name: 'Create' }).click();
  await tournament.click();
  await expect(tournament).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 2, name: 'Tournament' })).toBeVisible();

  await page.getByRole('button', { name: /New deck/ }).first().click();
  const createDialog = page.getByRole('dialog', { name: 'Create a deck' });
  await createDialog.getByPlaceholder('Untitled Deck').fill('E2E Brew');
  await createDialog.getByRole('button', { name: 'Create' }).click();
  const name = page.getByRole('textbox', { name: 'Deck name' });
  await expect(name).toHaveValue('E2E Brew', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();

  await name.fill('E2E Brew v2');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(name).toHaveValue('E2E Brew');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 });

  const format = page.getByRole('combobox', { name: 'Format' });
  await format.selectOption('legacy');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Control+z');
  await expect(format).toHaveValue('commander');
  await page.keyboard.press('Control+y');
  await expect(format).toHaveValue('legacy');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 15_000 });

  const deckTile = page.getByRole('article', { name: 'E2E Brew' });
  await navRailLink(page, 'Decks').click();
  await tournament.click();
  await expect(deckTile).toBeVisible({ timeout: 15_000 });

  await deckTile.getByRole('button', { name: 'More actions for E2E Brew' }).click();
  await page.getByRole('menuitem', { name: 'Move to folder…' }).click();
  await page.getByRole('combobox', { name: 'To folder' }).selectOption({ label: 'Server deck storage' });
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByText('This folder is empty.')).toBeVisible({ timeout: 15_000 });

  await folders.getByRole('button', { name: /^All decks/ }).click();
  await expect(deckTile).toBeVisible();

  await tournament.click();
  await page.getByRole('button', { name: 'Folder actions for Tournament' }).click();
  await page.getByRole('menuitem', { name: 'Delete folder' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(tournament).toHaveCount(0, { timeout: 15_000 });
});

function cardsXml(codes: string[]) {
  const sets = codes.map((code) => `<set><name>${code}</name><longname>${code} long name</longname></set>`);
  const cards = codes.map((code) => `<card><name>${code} card</name><text>Rules</text><set>${code}</set></card>`);
  return `<cockatrice_carddatabase version="4"><sets>${sets.join('')}</sets><cards>${cards.join('')}</cards></cockatrice_carddatabase>`;
}

test('card files import, new sets are asked about, and sets can be reordered from the keyboard', async ({ page }) => {
  test.setTimeout(60_000);
  const { user } = await registerAndReachRooms(page);
  await page.getByRole('button', { name: user.username, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Import cards' }).click();
  const dialog = page.getByRole('dialog', { name: 'Card database' });
  const tab = (name: string) => dialog.getByRole('tab', { name });
  const importFile = async (name: string, codes: string[]) => {
    await dialog.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/xml', buffer: Buffer.from(cardsXml(codes)) });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Imported 1 card file.')).toBeVisible();
  };

  await test.step('notifications stay available behind the dialog', async () => {
    const notifications = page.locator('[data-modal-exempt]');
    await expect(notifications).not.toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('[aria-hidden="true"], [inert]').filter({ has: notifications })).toHaveCount(0);
  });

  await test.step('the first import does not ask about sets, the next one does', async () => {
    await importFile('cards.xml', ['AAA', 'BBB', 'CCC']);
    await expect(page.getByRole('alertdialog')).toBeHidden();
    await tab('Loaded data').click();
    await tab('Import cards').click();
    await importFile('custom.xml', ['NEW']);

    const prompt = page.getByRole('alertdialog', { name: 'New sets found' });
    await expect(prompt).toHaveAccessibleDescription(/Set code\(s\): NEW\. Do you want to enable/);
    await expect(prompt.getByRole('button', { name: 'Yes', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(prompt).toBeHidden();
    await expect(dialog.getByRole('button', { name: 'Done' })).toBeFocused();
  });

  await test.step('arrow keys move between tabs, and Enter opens one', async () => {
    await tab('Import cards').focus();
    await page.keyboard.press('End');
    await expect(tab('Custom tokens')).toBeFocused();
    await expect(tab('Import cards')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Done' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(tab('Import cards')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('tabpanel', { name: 'Manage sets' })).toBeVisible();
  });

  await test.step('a set moves, stays selected and is saved', async () => {
    const codes = dialog.locator('[role="gridcell"].is-code');
    await expect(codes).toHaveCount(4);
    const [first, second, ...rest] = await codes.allTextContents();
    await dialog.getByRole('grid', { name: 'Sets' }).focus();
    await page.keyboard.press('ArrowDown');
    await dialog.getByRole('button', { name: 'Move selected set down' }).focus();
    await page.keyboard.press('Enter');
    await expect(codes).toHaveText([second, first, ...rest]);
    await expect(dialog.getByRole('row', { selected: true })).toContainText(first);
    await dialog.getByRole('checkbox', { name: second }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: user.username, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Import cards' }).click();
    await expect(tab('Import cards')).toBeFocused();
    await tab('Manage sets').click();
    await expect(codes).toHaveText([second, first, ...rest]);
    await expect(dialog.getByRole('checkbox', { name: second })).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});
