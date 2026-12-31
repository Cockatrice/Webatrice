import { expect, test, type Page } from '@playwright/test';
import { openChats, openHarness, type LayoutWindow } from '../fixtures/harness';

const message = (page: Page, from: string, text: string) => page.evaluate(([sender, body]) =>
  (window as LayoutWindow).layoutHarness.privateMessage(sender, body), [from, text]);

/** What assistive technology is given: the names of every node Chromium does not leave out. */
async function exposedNames(page: Page): Promise<string[]> {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  await session.detach();
  return nodes.filter((node) => !node.ignored).map((node) => String(node.name?.value ?? '')).filter(Boolean);
}

async function expectOnlyDialogAndMessage(page: Page, browserName: string, background: string, text: string) {
  const live = page.locator('[aria-live="polite"]').filter({ hasText: text });
  await expect(live).toHaveCount(1);
  expect(await live.evaluate((region) => region.closest('[inert],[aria-hidden="true"]'))).toBeNull();
  const behind = page.locator('#root').getByRole('button', { name: background, includeHidden: true }).first();
  await behind.evaluate((button: HTMLElement) => button.focus());
  await expect(behind).not.toBeFocused();
  if (browserName === 'chromium') {
    const names = await exposedNames(page);
    expect(names).toContain(text);
    expect(names).not.toContain(background);
  }
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('a deck dialog leaves messages readable, the page behind it inactive, and gives focus back @smoke', async ({ page, browserName }) => {
  await openHarness(page, { route: 'decks' });
  const opener = page.getByRole('button', { name: 'New deck' }).first();
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Create a deck' });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);

  await message(page, 'mainman879', 'Are you free for a game?');
  await expectOnlyDialogAndMessage(page, browserName, 'New deck', 'Are you free for a game?');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test('a message from a chat already on screen is announced, not shown again, while a dialog covers it', async ({ page, browserName }) => {
  await openHarness(page);
  await openChats(page, 1);
  await message(page, 'mainman879', 'Seen in the chat window');
  await expect(page.locator('[data-modal-exempt]')).toHaveText('');

  await page.locator('[data-battlefield-owner="1"]').focus();
  await page.keyboard.press('Control+i');
  const dialog = page.getByRole('dialog', { name: 'Roll Dice' });
  await expect(dialog.getByRole('textbox', { name: 'Number of sides' })).toBeFocused();
  await message(page, 'mainman879', 'Covered by the dialog');
  await expectOnlyDialogAndMessage(page, browserName, 'Upkeep', 'Covered by the dialog');
  expect(await page.getByTestId('toast').count()).toBe(0); // Not a retrying check, which a toast could outlast.

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-battlefield-owner="1"]')).toBeFocused();
});

test('a message is announced while a server notice covers the open notifications', async ({ page, browserName }) => {
  await openHarness(page, { route: 'home' });
  await page.getByRole('button', { name: 'Notifications' }).focus();
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('complementary', { name: 'Notifications' });
  await expect(drawer).toBeFocused();
  await message(page, 'mainman879', 'Listed in the drawer');
  await expect(drawer).toContainText('Listed in the drawer');
  await expect(page.locator('[data-modal-exempt]')).toHaveText('');

  await page.evaluate(() => (window as LayoutWindow).layoutHarness.notice('Restart soon', 'Games are saved first.'));
  const notice = page.getByRole('dialog', { name: 'Restart soon' });
  await expect(notice).toBeVisible();
  await message(page, 'mainman879', 'Behind the notice');
  await expectOnlyDialogAndMessage(page, browserName, 'Close notifications', 'Behind the notice');
  expect(await page.getByTestId('toast').count()).toBe(0);

  await page.keyboard.press('Enter');
  await expect(notice).toBeHidden();
  await expect(drawer).toBeFocused();
});

test('a toast behind a dialog offers nothing to press, and pressing it leaves the dialog open @smoke', async ({ page }) => {
  await openHarness(page, { route: 'decks' });
  await page.getByRole('button', { name: 'New deck' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Create a deck' });
  await expect(dialog).toBeVisible();
  await message(page, 'mainman879', 'Are you there?');
  const toast = page.getByTestId('toast');
  await expect(toast).toContainText('Are you there?');
  const box = (await toast.boundingBox())!;
  expect.soft(await toast.getByRole('button').count()).toBe(0);
  for (const x of [box.x + box.width / 2, box.x + box.width - 60]) {
    await page.mouse.click(x, box.y + box.height / 2);
    await expect(dialog).toBeVisible();
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await message(page, 'mainman879', 'Hello again');
  await toast.filter({ hasText: 'Hello again' }).getByRole('button', { name: 'Reply' }).click();
  await expect(page.getByRole('textbox', { name: /mainman879/ })).toBeFocused();
});

test('pressing the backdrop beside a toast still closes the dialog', async ({ page }) => {
  await openHarness(page, { route: 'decks' });
  await page.getByRole('button', { name: 'New deck' }).first().click();
  await message(page, 'mainman879', 'Are you there?');
  await expect(page.getByTestId('toast')).toBeVisible();
  await page.mouse.click(20, 850);
  await expect(page.getByRole('dialog', { name: 'Create a deck' })).toBeHidden();
});

for (const [deckSave, problem] of [
  ['failed', 'The deck could not be saved.'],
  ['tooLarge', 'Too large to save.'],
] as const) {
  test(`a deck that is not saved (${deckSave}) says so in the dialog that is open, and once @smoke`, async ({ page }) => {
    await openHarness(page, { route: 'decks', deckSave });
    const row = page.getByRole('button', { name: 'Actions for Lightning Bolt', exact: true });
    const alerts = page.locator('[role="alert"]').filter({ hasText: problem });
    const usable = page.locator('[role="alert"]:not([inert] *)').filter({ hasText: problem });
    const openDetails = async () => {
      await row.focus();
      await page.keyboard.press('Enter');
      await page.getByRole('menuitem', { name: 'Card details' }).click();
    };
    await openDetails();
    const details = page.getByRole('dialog', { name: 'Lightning Bolt' });
    await expect(details).toBeVisible();
    await expect(alerts).toHaveCount(0);

    const more = details.getByRole('button', { name: 'Increase quantity' });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(details.getByRole('alert')).toContainText(problem);
    await expect(details.getByRole('alert')).toBeInViewport({ ratio: 1 });
    await expect(usable).toHaveCount(1);
    await expect(more).toBeFocused();

    if (deckSave === 'failed') {
      await details.getByRole('button', { name: 'Retry' }).focus();
      await page.keyboard.press('Enter');
      await expect(details.getByRole('alert')).toHaveCount(0);
      expect(await details.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
      await expect(details.getByRole('alert')).toContainText(problem);
    }

    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
    await expect(alerts).toHaveCount(1);
    await expect(usable).toHaveCount(1);

    await page.getByRole('button', { name: /^More: open deck/ }).click();
    await page.getByRole('menuitem', { name: 'Banner card…' }).click();
    const banner = page.getByRole('dialog', { name: 'Banner card…' });
    await expect(banner.getByRole('alert')).toContainText(problem);
    await expect(usable).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(banner).toBeHidden();
    await expect(alerts).toHaveCount(1);
  });
}

test('a deck that is too large to save can still be exported from a low window @smoke', async ({ page }) => {
  await openHarness(page, { route: 'decks', deckSave: 'tooLarge' });
  await page.getByRole('button', { name: 'Actions for Lightning Bolt', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Remove one' }).click();
  await expect(page.getByRole('alert')).toContainText('Too large to save.');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Export deck' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export deck' });
  await dialog.getByRole('button', { name: /^Cockatrice/ }).click();

  for (const height of [600, 560, 420]) {
    await page.setViewportSize({ width: 1024, height });
    for (const control of [
      dialog.getByRole('button', { name: 'Close' }),
      dialog.getByRole('button', { name: 'Copy' }),
      dialog.getByRole('button', { name: /^Download/ }),
    ]) {
      await control.focus(); // Scrolls to it, though a browser may leave its last pixel out.
      await expect.soft(control, `at ${height}px`).toBeInViewport({ ratio: 0.9 });
      await control.click({ trial: true, timeout: 5_000 });
    }
    await expect.soft(dialog.getByRole('alert'), `at ${height}px`).toBeInViewport({ ratio: 1 });
  }
});
