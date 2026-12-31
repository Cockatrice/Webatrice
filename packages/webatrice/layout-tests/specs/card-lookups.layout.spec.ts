import { expect, test, type Page, type Route } from '@playwright/test';
import { openHarness } from '../fixtures/harness';

const API = 'https://api.scryfall.com';
const NEXT_PAGE = `${API}/cards/search?page=2`;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST',
  'access-control-allow-headers': 'content-type',
};

type Answer = { status?: number; body: unknown } | 'offline';

/** Answers the app's Scryfall requests. Pictures keep the harness's own stand-in, and nothing reaches the network. */
async function stubScryfall(page: Page, answer: (url: string, body: string | null) => Answer): Promise<void> {
  await page.route((url) => url.origin === API, async (route: Route) => {
    const request = route.request();
    if (new URL(request.url()).searchParams.get('format') === 'image') {
      await route.fallback();
      return;
    }
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS });
      return;
    }
    const result = answer(request.url(), request.postData());
    if (result === 'offline') {
      await route.abort('internetdisconnected');
      return;
    }
    await route.fulfill({
      status: result.status ?? 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(result.body),
    });
  });
}

const printing = (set: string) => ({ id: `id-${set}`, name: 'Lightning Bolt', set, collector_number: '1' });
const NOT_FOUND = { status: 404, body: { object: 'error', code: 'not_found' } };

for (const width of [1440, 420]) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('the printing picker keeps the first page when the next fails, and a retry completes it', async ({ page }) => {
      await openHarness(page, { route: 'decks', deckSave: 'failed' });
      let nextPageWorks = false;
      await stubScryfall(page, (url) => {
        if (url === NEXT_PAGE) {
          return nextPageWorks ? { body: { data: [printing('old')], has_more: false } } : { status: 500, body: {} };
        }
        return url.includes('unique=prints')
          ? { body: { data: [printing('new')], has_more: true, next_page: NEXT_PAGE } } : NOT_FOUND;
      });

      const row = page.getByRole('button', { name: 'Actions for Lightning Bolt', exact: true });
      await row.focus();
      await page.keyboard.press('Enter');
      await page.getByRole('menuitem', { name: 'Change printing' }).click();
      const picker = page.getByRole('dialog', { name: 'Choose printing' });
      const warning = picker.getByRole('alert');
      await expect(warning).toContainText('Some printings may be missing');
      await expect(warning).toBeInViewport({ ratio: 1 });
      await expect(picker.getByTitle('NEW · Lightning Bolt')).toBeEnabled();

      nextPageWorks = true;
      await warning.getByRole('button', { name: 'Retry' }).focus();
      await page.keyboard.press('Enter');
      await expect(picker.getByTitle('OLD · Lightning Bolt')).toBeVisible();
      await expect(picker.getByTitle('NEW · Lightning Bolt')).toBeVisible();
      await expect(warning).toHaveCount(0);
      expect(await picker.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
    });

    test('a deck import tells cards it could not check from unknown ones, and a retry checks them', async ({ page }) => {
      await openHarness(page, { route: 'decks' });
      let online = false;
      await stubScryfall(page, (url) => {
        if (!online) {
          return 'offline';
        }
        return url.endsWith('/cards/collection') ? { body: { data: [printing('new')], not_found: [{ name: 'Nonesuch' }] } } : NOT_FOUND;
      });

      await page.getByRole('button', { name: 'Import', exact: true }).first().click();
      await page.getByRole('menuitem', { name: /^Paste a list/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Import a deck' });
      await dialog.getByRole('textbox', { name: 'Decklist' }).fill('4 Lightning Bolt\n1 Nonesuch');
      await dialog.getByRole('button', { name: 'Next: check cards' }).click();

      const warning = dialog.getByRole('alert');
      await expect(warning).toContainText('couldn\'t be checked');
      await expect(warning).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole('listitem').filter({ hasText: 'not checked' })).toHaveCount(2);
      await expect(dialog.getByText('unknown', { exact: true })).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: /^Import 5 cards/ })).toBeEnabled();

      online = true;
      await warning.getByRole('button', { name: 'Retry' }).focus();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('listitem').filter({ hasText: 'unknown' })).toHaveText(/Nonesuch/);
      await expect(dialog.getByText('4 matched')).toBeVisible();
      await expect(warning).toHaveCount(0);
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    });
  });
}
