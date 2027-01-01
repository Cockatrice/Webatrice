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

  const badge = mage.getByText('3', { exact: true });
  await mage.evaluate((el) => el.style.setProperty('--card-counter-2', '#081020'));
  await expect(badge).toHaveCSS('background-color', 'rgb(8, 16, 32)');
  await expect(badge).toHaveCSS('color', 'rgb(255, 255, 255)');
  await mage.evaluate((el) => el.style.setProperty('--card-counter-2', '#ffffff'));
  await expect(badge).toHaveCSS('color', 'rgb(0, 0, 0)');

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
});
