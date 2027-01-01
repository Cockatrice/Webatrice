import { expect, test } from '@playwright/test';
import { openHarness } from '../fixtures/harness';

test('battlefield labels fit the visible card in a four-player game', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page, { players: 4 });
  const card = (name: RegExp) => page.locator('[data-zone="battlefield"]').and(page.getByRole('option', { name }));

  // The card and art turn clockwise, but the name and stats still read
  // left to right, at the top and bottom of the resulting landscape card.
  for (const name of [/^Llanowar Elves,/, /^Old Gnawbone,/]) {
    const tapped = card(name);
    const box = (await tapped.boundingBox())!;
    const label = (await tapped.locator('.seat-card-name').boundingBox())!;
    const stats = (await tapped.locator('.seat-card-stats span').boundingBox())!;
    expect(box.width).toBeGreaterThan(box.height);
    expect(label.width).toBeGreaterThan(label.height);
    expect(label.y).toBeCloseTo(box.y + 1, 0);
    expect(stats.x).toBeGreaterThan(box.x + box.width / 2);
    expect(stats.y).toBeGreaterThanOrEqual(label.y + label.height);
    expect(stats.y + stats.height).toBeLessThanOrEqual(box.y + box.height);
  }

  const mage = card(/^Fathom Mage,/);
  const name = (await mage.locator('.seat-card-name').boundingBox())!;
  const counter = (await mage.getByText('3', { exact: true }).boundingBox())!;
  const stats = (await mage.getByText('1/1', { exact: true }).boundingBox())!;
  expect(counter.y).toBeGreaterThanOrEqual(name.y + name.height);
  expect(counter.y + counter.height).toBeLessThanOrEqual(stats.y);

  const attachment = (await card(/^Rancor,/).locator('.seat-card-spine').boundingBox())!;
  const birds = card(/^Birds of Paradise,/);
  const parent = (await birds.boundingBox())!;
  expect(attachment.height).toBeGreaterThan(attachment.width);
  expect(attachment.x + attachment.width).toBeLessThanOrEqual(parent.x);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await birds.dblclick();
  const above = (await card(/^Rancor,/).locator('.seat-card-name').boundingBox())!;
  expect(above.width).toBeGreaterThan(above.height);
  expect(above.y + above.height).toBeLessThanOrEqual((await birds.boundingBox())!.y);

  // Double-click the exposed name, not the covered centre of the card.
  await page.mouse.dblclick(above.x + above.width / 2, above.y + above.height / 2);
  await page.mouse.move(0, 0);
  const rancor = card(/^Rancor, tapped, attached$/);
  const side = (await rancor.locator('.seat-card-spine').boundingBox())!;
  expect(side.x + side.width).toBeLessThanOrEqual((await birds.boundingBox())!.x);
  expect(side.y + side.height).toBeLessThanOrEqual((await rancor.locator('svg').boundingBox())!.y);
});

test('counter text follows Appearance changes in both themes', async ({ page }) => {
  await openHarness(page, { players: 4 });
  const badge = page.getByRole('option', { name: /^Fathom Mage,/ }).getByText('3', { exact: true });
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    for (const [color, background, text] of [
      ['081020', 'rgb(8, 16, 32)', 'rgb(255, 255, 255)'],
      ['ffffff', 'rgb(255, 255, 255)', 'rgb(0, 0, 0)'],
    ]) {
      await page.evaluate(async (cardCounterColorC) => {
        const url = '/src/hooks/useSettings.ts';
        const settings: typeof import('../../src/hooks/useSettings') = await import(url);
        await settings.updateSettings({ cardCounterColorC });
      }, color);
      await expect(badge).toHaveCSS('background-color', background);
      await expect(badge).toHaveCSS('color', text);
    }
  }
});

test('a tapped card at minimum scale fits six counters and exposes both attachment labels', async ({ page }) => {
  await openHarness(page, { players: 4 });
  await page.addScriptTag({ type: 'module', url: '/layout-tests/fixtures/dense-seat-card.tsx' });
  const card = page.getByTestId('dense-1');
  const badges = card.locator('.seat-card-counters span');
  await expect(badges).toHaveText(['12', '22', '33', '44', '55', '66']);
  const frame = (await card.boundingBox())!;
  expect(frame.width).toBeCloseTo(51);
  expect(frame.height).toBeCloseTo(36);
  // Only the nearest attachment has an exposed title strip. The next
  // attachment lies at the same height, one stack offset farther left.
  const near = page.getByTestId('dense-2');
  const top = (await near.locator('.seat-card-name').boundingBox())!;
  const spine = (await page.getByTestId('dense-3').locator('.seat-card-spine').boundingBox())!;
  expect(top.y + top.height).toBeLessThanOrEqual(frame.y);
  expect(spine.x + spine.width).toBeLessThanOrEqual((await near.boundingBox())!.x);

  const arrow = (await card.locator('.seat-card-top-arrow').boundingBox())!;
  const title = (await card.locator('.seat-card-name').boundingBox())!;
  const name = (await card.getByText('Bear', { exact: true }).boundingBox())!;
  const note = (await card.getByText('A', { exact: true }).boundingBox())!;
  const stats = (await card.getByText('12/12', { exact: true }).boundingBox())!;
  expect(arrow.x + arrow.width).toBeLessThanOrEqual(name.x);
  expect(note.width).toBeGreaterThan(0);
  expect(note.x + note.width).toBeLessThanOrEqual(stats.x);
  expect(stats.x + stats.width).toBeLessThanOrEqual(frame.x + frame.width);
  expect(stats.y + stats.height).toBeLessThanOrEqual(frame.y + frame.height);
  const boxes = await badges.evaluateAll((els) => els.map((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    return { left, right, top, bottom, size: parseFloat(getComputedStyle(el).fontSize) };
  }));
  boxes.forEach((box, i) => {
    expect(box.size).toBeGreaterThanOrEqual(8);
    expect(box.top).toBeGreaterThanOrEqual(Math.max(arrow.y + arrow.height, title.y + title.height));
    expect(box.bottom).toBeLessThanOrEqual(Math.min(note.y, stats.y));
    expect(box.left).toBeGreaterThanOrEqual(i % 3 ? boxes[i - 1].right : frame.x);
    expect(box.right).toBeLessThanOrEqual(frame.x + frame.width);
    if (i >= 3) {
      expect(box.top).toBeGreaterThanOrEqual(boxes[i - 3].bottom);
    }
  });
});

test('each attachment name stays on its own exposed edge as siblings tap', async ({ page }) => {
  await openHarness(page, { players: 4 });
  await page.addScriptTag({ type: 'module', url: '/layout-tests/fixtures/dense-seat-card.tsx' });
  const parent = page.getByTestId('dense-1');
  const near = page.getByTestId('dense-2');
  const far = page.getByTestId('dense-3');

  // Exercise all eight orientations without moving the pointer over the fan.
  for (const toggle of [near, far, near, parent, near, far, near, parent]) {
    const info = toggle.locator('.seat-card-info');
    const tapped = await info.getAttribute('data-tapped');
    await toggle.dispatchEvent('dblclick');
    await expect(info).toHaveAttribute('data-tapped', String(tapped !== 'true'));
    for (const card of [near, far]) {
      const label = card.locator('.seat-card-name, .seat-card-spine');
      if (await card.locator('.seat-card-info').getAttribute('data-tapped') === 'true') {
        const spine = (await label.boundingBox())!;
        const arrow = (await card.locator('.seat-card-stats svg').boundingBox())!;
        expect(spine.y + spine.height).toBeLessThanOrEqual(arrow.y);
      }
      const exposed = await label.evaluate((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        const owner = el.closest('[data-testid]');
        // Use whole pixels inside each edge. WebKit rounds 104.5 up
        // to 105, which can hit the first row of the next card.
        for (let x = Math.ceil(left) + 1; x <= right - 1; x += 2) {
          for (let y = Math.ceil(top) + 1; y <= bottom - 1; y += 2) {
            if (!owner?.contains(document.elementFromPoint(x, y))) {
              return false;
            }
          }
        }
        return right - left > 5 && bottom - top > 5;
      });
      expect(exposed, await label.textContent() ?? '').toBe(true);
    }
  }
});

test('enlarging a mixed stack keeps Pacifism readable in the corner and on the spine', async ({ page }) => {
  await openHarness(page, { players: 4 });
  await page.addScriptTag({ type: 'module', url: '/layout-tests/fixtures/dense-seat-card.tsx' });
  await page.getByTestId('dense-1').dispatchEvent('dblclick');
  await page.getByTestId('dense-2').dispatchEvent('dblclick');
  const far = page.getByTestId('dense-3');

  // The old rules dropped the end of the name at 49px and 53px respectively.
  for (const width of [48, 49, 52, 53, 72]) {
    await page.evaluate(async (w) => {
      const url = '/layout-tests/fixtures/dense-seat-card.tsx';
      const fixture: typeof import('../fixtures/dense-seat-card') = await import(url);
      fixture.renderDenseSeatCard(w / 72);
    }, width);
    await expect(far.locator('.seat-card')).toHaveCSS('width', `${width}px`);
    const corner = far.locator('[data-attachment-edge="corner"]');
    await expect(corner).toHaveText('Pacifism');
    expect(await corner.evaluate((el) => el.scrollWidth <= el.clientWidth), `corner at ${width}px`).toBe(true);

    await far.dispatchEvent('dblclick');
    const spine = far.locator('.seat-card-spine');
    await expect(spine).toHaveText('Pacifism');
    const fits = await spine.locator('span').evaluate((el) => el.clientHeight > 0 && el.scrollHeight <= el.clientHeight);
    expect(fits, `spine at ${width}px`).toBe(true);
    const label = (await spine.boundingBox())!;
    const arrow = (await far.locator('.seat-card-stats svg').boundingBox())!;
    expect(label.y + label.height).toBeLessThanOrEqual(arrow.y);
    await far.dispatchEvent('dblclick');
  }
});
