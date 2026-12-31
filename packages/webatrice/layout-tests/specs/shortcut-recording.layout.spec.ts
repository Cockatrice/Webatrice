import { expect, test, type Locator, type Page } from '@playwright/test';
import { tabTo } from '../../e2e/fixtures/keyboard';
import { showNotice } from '../fixtures/dialogs';
import { openHarness } from '../fixtures/harness';

async function openShortcuts(page: Page) {
  await openHarness(page, { route: 'home' });
  await page.getByRole('button', { name: 'Alex', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Shortcuts', exact: true }).click();
  await page.getByRole('heading', { name: 'Keyboard Shortcuts' }).waitFor();
}

const pencil = (page: Page, action: string) => page.getByRole('button', { name: `Edit shortcut for ${action}`, exact: true });
const row = (page: Page, action: string) => pencil(page, action).locator('xpath=ancestor::div[contains(@class, "grid")][1]');
const inDialog = (dialog: Locator, name: string) => dialog.getByRole('button', { name, exact: true });

async function edit(page: Page, action: string): Promise<Locator> {
  await pencil(page, action).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: action, exact: true });
  await dialog.waitFor();
  return dialog;
}

test('a keyboard player can record a shortcut, save it and find it after a reload @smoke', async ({ page }) => {
  await openShortcuts(page);
  const dialog = await edit(page, 'Previous phase');

  await page.keyboard.press('Control+KeyK');
  await tabTo(page, inDialog(dialog, 'Save'), 10);
  await page.keyboard.press('Enter');

  await expect(dialog).toBeHidden();
  await expect(pencil(page, 'Previous phase')).toBeFocused();
  await expect(row(page, 'Previous phase')).toContainText('Ctrl+K');

  await openShortcuts(page);
  await expect(row(page, 'Previous phase')).toContainText('Ctrl+K');
});

test('saving an untouched shortcut keeps its default', async ({ page }) => {
  await openShortcuts(page);
  const before = await row(page, 'Next phase').innerText();
  const dialog = await edit(page, 'Next phase');

  await inDialog(dialog, 'Save').click();

  await expect(dialog).toBeHidden();
  expect(await row(page, 'Next phase').innerText()).toBe(before);
});

test('Escape closes the editor and changes nothing', async ({ page }) => {
  await openShortcuts(page);
  const dialog = await edit(page, 'Previous phase');
  await page.keyboard.press('Control+KeyK');
  await page.keyboard.press('Escape');

  await expect(dialog).toBeHidden();
  await expect(pencil(page, 'Previous phase')).toBeFocused();
  await expect(row(page, 'Previous phase')).toContainText('No binding');
});

for (const [press, code, shown] of [
  ['Tab', 'Tab', 'Tab'],
  ['Shift+Tab', 'Tab', 'Shift+Tab'],
  ['Enter', 'Enter', 'Enter'],
  ['Space', 'Space', 'Space'],
]) {
  test(`holding ${press} records it once and leaves focus and Save alone`, async ({ page }) => {
    await openShortcuts(page);
    const dialog = await edit(page, 'Previous phase');
    const shift = press.startsWith('Shift');

    if (shift) {
      await page.keyboard.down('Shift');
    }
    // Playwright sends every press after the first as a repeat, as a held key does.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.down(code);
    }
    await page.keyboard.up(code);
    if (shift) {
      await page.keyboard.up('Shift');
    }

    await expect(inDialog(dialog, 'Add another combination')).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Remove', exact: true })).toHaveCount(1);
    await expect(dialog.locator('[aria-live="polite"]')).toContainText(shown);

    await tabTo(page, inDialog(dialog, 'Save'), 10);
    await page.keyboard.press('Space');
    await expect(dialog).toBeHidden();
    await expect(row(page, 'Previous phase')).toContainText(shown);
  });
}

test('a keyboard player can add a second combination and remove the first', async ({ page }) => {
  await openShortcuts(page);
  const dialog = await edit(page, 'Next phase');
  const remove = dialog.getByRole('button', { name: 'Remove', exact: true });
  await expect(remove).toHaveCount(2);
  await expect(inDialog(dialog, 'Add another combination')).toBeFocused();

  // Held for a moment, the Enter that starts the recording is not recorded.
  for (let i = 0; i < 3; i++) {
    await page.keyboard.down('Enter');
  }
  await page.keyboard.up('Enter');
  await expect(inDialog(dialog, 'Press a key combination…')).toBeFocused();
  await page.keyboard.press('Control+KeyJ');
  await expect(remove).toHaveCount(3);

  await tabTo(page, remove.first(), 10);
  await page.keyboard.press('Enter');
  await expect(remove).toHaveCount(2);
  await expect(inDialog(dialog, 'Add another combination')).toBeFocused();

  await tabTo(page, inDialog(dialog, 'Save'), 10);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(row(page, 'Next phase')).toContainText('Ctrl+J');
  await expect(row(page, 'Next phase')).not.toContainText('Tab');

  await openShortcuts(page);
  await expect(row(page, 'Next phase')).toContainText('Ctrl+J');
  await expect(row(page, 'Next phase')).not.toContainText('Tab');
});

test('Tab still works when the release of the recorded key never arrives', async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener('keyup', (event) => event.stopImmediatePropagation(), true);
  });
  await openShortcuts(page);
  const dialog = await edit(page, 'Previous phase');

  await page.keyboard.press('Tab');
  await expect(inDialog(dialog, 'Add another combination')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(inDialog(dialog, 'Cancel')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');

  await expect(dialog).toBeHidden();
  await expect(row(page, 'Previous phase')).toContainText('Tab');
});

for (const key of ['Enter', 'Escape']) {
  test(`${key} answers a notice that arrives while recording, and recording goes on`, async ({ page }) => {
    await openShortcuts(page);
    const dialog = await edit(page, 'Previous phase');
    await showNotice(page, 'Restart soon', 'Games are saved first.');
    const notice = page.getByRole('dialog', { name: 'Restart soon' });
    await expect(notice.getByRole('button', { name: 'OK' })).toBeFocused();

    await page.keyboard.press(key);
    await expect(notice).toBeHidden();
    await expect(inDialog(dialog, 'Press a key combination…')).toBeFocused();

    await page.keyboard.press('Control+KeyK');
    await expect(dialog.locator('[aria-live="polite"]')).toContainText('Ctrl+K');
  });
}
