import { expect, test } from '@playwright/test';

import { openHarness, settle, type LayoutWindow } from '../fixtures/harness';

// A horizontal scrollbar can take space from the pointer below the active phase.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('the end of a long phase name fits inside the turn bar at larger text sizes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('i18nextLng', 'ru'));
  await openHarness(page);
  const bar = page.getByTestId('turn-bar');
  const label = bar.locator('.turn-phase-short');
  for (const width of [900, 1024, 1152]) {
    await page.setViewportSize({ width, height: 768 });
    for (const scale of ['1.0715', '1.3']) {
      await page.evaluate((value) => document.documentElement.style.setProperty('--fs-scale', value), scale);
      await settle(page);
      const track = bar.getByTestId('phase-bar');
      const bounds = await track.boundingBox();
      for (const [phase, word] of [[5, 'атакующих'], [6, 'блокирующих']] as const) {
        await page.evaluate((step) => (window as LayoutWindow).layoutHarness.setTurn(1, step), phase);
        await expect(label).toContainText(word);
        await expect(label).toBeVisible();
        expect(await label.evaluate((el) => {
          const row = el.closest('[data-testid="turn-bar"]')!.getBoundingClientRect();
          const owner = el.closest('.turn-info')!.querySelector('[data-testid="turn-bar-active"]')!;
          const cell = el.parentElement!.getBoundingClientRect();
          const rect = el.getBoundingClientRect();
          const text = document.createRange();
          text.selectNodeContents(el);
          // Firefox includes font leading in scrollHeight even for two unclipped lines.
          const lines = Array.from(text.getClientRects());
          const fits = lines.every((line) =>
            line.left >= rect.left && line.right <= rect.right + 1 && line.top + line.height / 2 <= rect.bottom);
          return row.height === 44 && owner.getBoundingClientRect().top >= row.top
            && owner.scrollWidth <= owner.clientWidth && rect.top >= row.top && rect.bottom <= row.bottom
            && rect.left >= cell.left && rect.right <= cell.right + 1
            && lines.length > 0 && lines.length <= 2 && fits;
        }), `${word} at ${width}px, scale ${scale}`).toBe(true);
        expect(await track.boundingBox()).toEqual(bounds);
      }
    }
  }
});

test('a narrow turn bar lets the keyboard reach every spell and pass once', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await openHarness(page, { busyStack: true });
  await page.evaluate(() => (window as LayoutWindow).layoutHarness.setTurn(3, 4));
  const bar = page.getByTestId('turn-bar');
  const stack = bar.getByRole('group', { name: 'Stack' });
  const spells = stack.getByRole('button');
  await expect(spells).toHaveCount(3);
  const phases = bar.getByTestId('phase-bar');
  await expect.poll(() => phases.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await phases.hover();
  await page.mouse.wheel(0, 150);
  await expect.poll(() => phases.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await bar.getByRole('button', { name: 'End', exact: true }).focus();
  for (const spell of await spells.all()) {
    await page.keyboard.press('Tab');
    // Firefox also tabs to the scrollable group.
    if (await stack.evaluate((el) => el.matches(':focus'))) {
      await page.keyboard.press('Tab');
    }
    await expect(spell).toBeFocused();
    await expect(spell).toBeInViewport({ ratio: 0.95 });
  }
  await page.keyboard.press('Tab');
  const pass = bar.getByRole('button', { name: /^Pass turn/ });
  await expect(pass).toBeFocused();
  await expect(pass).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as LayoutWindow).layoutHarness.gameCommands)).toEqual(['nextTurn']);
});
