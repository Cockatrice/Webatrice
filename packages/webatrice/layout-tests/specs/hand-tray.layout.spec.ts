import { expect, test } from '@playwright/test';
import { openHarness, settle, type LayoutWindow } from '../fixtures/harness';

// Keep Chromium's non-overlay scrollbar so it takes space from the hand.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('the narrow hand tray keeps menus, translated labels and shortcuts inside their controls', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'de'));
  await page.setViewportSize({ width: 1024, height: 768 });
  await openHarness(page, { players: 2 });
  const tray = page.getByTestId('board-tray');
  await expect(tray.getByText('Enttappen', { exact: true })).toBeVisible();
  const actions = tray.locator('[data-tray-action]');
  await expect(actions).toHaveCount(6);
  for (const width of [1024, 900]) {
    await page.setViewportSize({ width, height: 768 });
    await settle(page);
    const hand = tray.getByRole('listbox');
    const title = hand.getByText('Cultivate', { exact: true });
    await expect(title).toBeInViewport({ ratio: 1 });
    const header = tray.locator('header');
    expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(header.getByRole('button')).toHaveCount(3);
    for (const action of await actions.all()) {
      const [label, keys] = await action.locator('span').evaluateAll((spans) => spans.map((span) => {
        const text = document.createRange();
        text.selectNodeContents(span);
        return text.getBoundingClientRect().toJSON();
      }));
      const box = (await action.boundingBox())!;
      expect(label.left).toBeCloseTo(keys.left, 0);
      expect(label.right).toBeLessThanOrEqual(box.x + box.width);
      expect(keys.right).toBeLessThanOrEqual(box.x + box.width);
      expect(keys.bottom).toBeLessThanOrEqual(box.y + box.height + 1);
    }
    const sideboard = tray.getByText('Sideboard', { exact: true });
    expect(await sideboard.evaluate((el) => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
  }
});

test('the German hand count stays visible as it moves from the menu to the heading', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'de'));
  await openHarness(page, { players: 2 });
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.resync('largeHand'));
  const tray = page.getByTestId('board-tray');
  await expect(tray.getByRole('option')).toHaveCount(25);
  const count = tray.locator('header').getByText(/25$/).filter({ visible: true });
  for (const width of [1006, 1007, 1020, 1021, 1022]) {
    await page.setViewportSize({ width, height: 768 });
    await settle(page);
    await expect(count).toHaveCount(1);
    // At a 336px hand the text can lose both digits to an ellipsis even when
    // scrollWidth equals clientWidth. Compare the fractional range to its clip.
    const fits = await count.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().right <= el.getBoundingClientRect().right;
    });
    expect(fits, 'hand count at viewport width ' + width).toBe(true);
  }
});

test('short trays keep the full action text and binding inside their own spans', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'fr'));
  await page.setViewportSize({ width: 1280, height: 720 });
  await openHarness(page, { players: 2 });
  const tray = page.getByTestId('board-tray');
  await expect(tray.getByText('Créer un jeton', { exact: true })).toBeVisible();
  const textSpans = tray.locator('[data-tray-action] span');
  await expect(textSpans).toHaveCount(12);
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 720 });
    await settle(page);
    const clipped = await textSpans.evaluateAll((spans) => spans.filter((span) => {
      const range = document.createRange();
      range.selectNodeContents(span);
      const text = range.getBoundingClientRect();
      const clip = span.getBoundingClientRect();
      const button = span.parentElement!.getBoundingClientRect();
      return span.scrollHeight > span.clientHeight || text.top < clip.top || text.bottom > clip.bottom
        || text.left < clip.left || text.right > clip.right || text.top < button.top || text.bottom > button.bottom;
    }).map((span) => span.textContent));
    expect(clipped, 'clipped text at viewport width ' + width).toEqual([]);
  }
});

test('the Spanish graveyard label and a two-digit count share one line', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'es'));
  await page.setViewportSize({ width: 1024, height: 720 });
  await openHarness(page, { players: 2 });
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.resync('largeHand'));
  const grave = page.getByTestId('board-tray').locator('[data-pile-count="10"]');
  await expect(grave.getByText('10', { exact: true })).toBeVisible();
  const name = grave.getByText('Cementerio', { exact: true });
  expect(await name.evaluate((el) => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
});

test('enlarged hand cards keep the first line of the name below the scroll edge', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openHarness(page);
  const hand = page.getByTestId('board-tray').getByRole('listbox');
  for (const name of ['Cultivate', 'Swords to Plowshares']) {
    const card = hand.getByRole('option').filter({ hasText: name });
    const face = card.locator('.seat-card');
    const resting = (await face.boundingBox())!;
    await card.hover();
    await settle(page);
    expect((await face.boundingBox())!.width).toBeGreaterThan(resting.width);
    // A text range includes space above the letters. Measure the font's
    // capital height on the first baseline instead of assuming a font.
    const top = await card.getByText(name, { exact: true }).evaluate((title) => {
      const cap = document.createElement('span');
      cap.style.cssText = 'display:inline-block;width:0;height:1cap';
      title.prepend(cap);
      const y = cap.getBoundingClientRect().top;
      cap.remove();
      return y;
    });
    expect(top, name).toBeGreaterThanOrEqual((await hand.boundingBox())!.y);
  }
});
