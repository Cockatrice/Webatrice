import { expect, test } from '@playwright/test';
import { openHarness } from '../fixtures/harness';

test('wrapped filters leave a usable game row at 125% zoom on a 1280 × 720 screen', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 576 });
  await openHarness(page, { route: 'dashboard' });
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'More filters' }).click();
  const panel = page.getByRole('dialog', { name: 'More filters' });
  await panel.getByRole('textbox', { name: 'Created by' }).fill('Wren_MTG, AnotherHost, OneMoreHost');
  for (const name of [
    'Hide password-protected games', 'Hide games by ignored users', 'Hide buddies-only games',
    'Hide open-decklist games', 'Only games spectators can watch',
  ]) {
    await panel.getByRole('checkbox', { name }).check();
  }
  await page.keyboard.press('Escape');

  const row = page.getByRole('row').filter({ hasText: 'Commander night with Wren' });
  await expect(row).toBeInViewport({ ratio: 0.99 });
  await row.click();
  await expect(row).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Remove filter: Spectators can watch' }).press('Enter');
  await page.getByRole('button', { name: 'Clear all' }).press('Enter');
  await expect(page.getByRole('button', { name: /^Remove filter:/ })).toHaveCount(0);
});

test('wrapped filters give way to a whole game row when text and rows are larger', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 576 });
  await openHarness(page, { route: 'dashboard' });
  // The room reads the row height as it opens.
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--fs-scale', '1.3');
    document.documentElement.style.setProperty('--row-h', '56px');
  });
  await page.getByRole('link', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'More filters' }).click();
  const panel = page.getByRole('dialog', { name: 'More filters' });
  for (const name of [
    'Hide password-protected games', 'Hide games by ignored users', 'Hide buddies-only games', 'Hide open-decklist games',
  ]) {
    await panel.getByRole('checkbox', { name }).check();
  }
  await page.keyboard.press('Escape');

  const firstRow = page.locator('[role="row"][aria-rowindex="2"]');
  await expect(firstRow).toBeInViewport({ ratio: 0.99 });
  // Pressing a hidden control scrolls to it, so check the wheel reaches the last filter and the next games first.
  const clearAll = page.getByRole('button', { name: 'Clear all' });
  await expect(clearAll).not.toBeInViewport({ ratio: 0.99 });
  await page.getByRole('button', { name: /^Remove filter:/ }).first().hover();
  await page.mouse.wheel(0, 600);
  await expect(clearAll).toBeInViewport({ ratio: 0.99 });
  await expect(firstRow).toBeInViewport({ ratio: 0.99 });
  await firstRow.hover();
  await page.mouse.wheel(0, 600);
  await expect(firstRow).not.toBeInViewport();

  await clearAll.press('Enter');
  await expect(page.getByRole('button', { name: /^Remove filter:/ })).toHaveCount(0);
});

for (const [width, height] of [[1024, 576], [853, 480]]) {
  test(`game details stay clear of the seats and buttons at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openHarness(page, { route: 'dashboard' });
    await page.getByRole('link', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: 'More filters' }).click();
    const panel = page.getByRole('dialog', { name: 'More filters' });
    for (const name of ['Hide games by ignored users', 'Hide buddies-only games']) {
      await panel.getByRole('checkbox', { name }).check();
    }
    await page.keyboard.press('Escape');

    const rows = page.locator('[role="row"][aria-rowindex]:not([aria-rowindex="1"])');
    await expect(rows.first()).toBeInViewport({ ratio: 0.99 });
    const collisions = () => rows.evaluateAll((elements) => elements.flatMap((row) => {
      const [game, ...others] = Array.from(row.querySelectorAll('[role="gridcell"]'));
      const boxes = (items: Iterable<Element>) => Array.from(items, (item) => ({ item, box: item.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 1 && box.height > 1);
      const edge = row.getBoundingClientRect();
      const taken = boxes(others.flatMap((cell) => Array.from(cell.children)));
      return boxes(game.querySelectorAll('*'))
        .filter(({ box }) => box.right > edge.right || box.bottom > edge.bottom || taken.some(({ box: other }) => (
          box.left < other.right - 1 && box.right > other.left + 1 && box.top < other.bottom - 1 && box.bottom > other.top + 1
        )))
        .map(({ item }) => `${game.textContent}: ${item.textContent}`);
    }));
    expect(await collisions()).toEqual([]);

    const join = rows.first().getByRole('button', { name: /^Join / });
    await join.click({ trial: true });
    await rows.first().focus();
    await page.keyboard.press('Space');
    await expect(rows.first()).toHaveAttribute('aria-selected', 'true');
    await expect(rows.first()).toBeInViewport({ ratio: 0.99 });

    for (const [search, badge] of [['Pauper gauntlet', 'In progress'], ['Precons only', 'Password']]) {
      await page.getByRole('searchbox', { name: 'Search game descriptions' }).fill(search);
      await expect(rows).toHaveCount(1);
      await expect(rows.getByText(badge, { exact: true })).toBeInViewport({ ratio: 0.99 });
      expect(await collisions()).toEqual([]);
    }
  });
}

// Russian has the widest Join button. 1176 is just past where the Watching column appears.
for (const { language, width, nameWidth } of [
  { language: 'en', width: 853, nameWidth: 150 },
  { language: 'ru', width: 853, nameWidth: 80 },
  { language: 'en', width: 1176, nameWidth: 200 },
  { language: 'ru', width: 1176, nameWidth: 180 },
]) {
  test(`columns fit their headings, names and buttons in ${language} at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((value) => localStorage.setItem('i18nextLng', value), language);
    await openHarness(page, { route: 'dashboard' });
    await page.locator('nav a[href="/room/1"]').first().click();
    const rows = page.locator('[role="grid"] [role="row"]');
    await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`));
    await expect.poll(() => rows.count()).toBeGreaterThan(8);

    const report = () => rows.evaluateAll((elements) => {
      const problems: string[] = [];
      const starts = elements.map((row) => {
        const edge = row.getBoundingClientRect();
        const cells = Array.from(row.querySelectorAll<HTMLElement>('[role="gridcell"], [role="columnheader"]'));
        const boxes = cells.map((cell) => Array.from(cell.querySelectorAll('*'))
          .map((item) => item.getBoundingClientRect())
          .filter((box) => box.width > 1 && box.height > 1));
        boxes.forEach((own, index) => {
          const others = boxes.slice(index + 1).flat();
          if (own.some((a) => a.left < edge.left || a.right > edge.right || a.bottom > edge.bottom || others.some((b) => (
            a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
          )))) {
            problems.push(`${row.textContent} (column ${index + 1})`);
          }
          if (index > 0 && own.some((box) => box.left < cells[index].getBoundingClientRect().left - 1)) {
            problems.push(`${row.textContent} (column ${index + 1} is too narrow)`);
          }
        });
        return cells.slice(1).map((cell) => Math.round(cell.getBoundingClientRect().left)).join();
      });
      return { problems, starts: new Set(starts).size };
    });
    await expect.poll(report).toEqual({ problems: [], starts: 1 });
    for (const [game, seats] of [['Precons only', '1 / 7'], ['Casual Commander, bracket 2', '2 / 8']]) {
      await expect(rows.filter({ hasText: game }).getByText(seats, { exact: true })).toBeVisible();
    }
    const name = rows.nth(1).getByRole('gridcell').first();
    expect(await name.evaluate((cell) => cell.clientWidth)).toBeGreaterThan(nameWidth);
  });
}
