import { expect, test, type Locator, type Page } from '@playwright/test';

import { openHarness, settle, type LayoutWindow } from '../fixtures/harness';

// Alex sits at the bottom. At this size their board is 118px wider than its pane.
// Kess's board, above, is mirrored and wider still.
const ALEX = 1;
const KESS = 2;
const ROWS = 3;

interface Point { x: number; y: number }

const board = (page: Page, playerId: number) => page.locator(`[data-battlefield-owner="${playerId}"]`);
const cardOn = (area: Locator, name: string) => area.getByRole('option', { name: new RegExp(`^${name}`) });
const ghost = (page: Page) => page.locator('[data-drag-ghost]');

/** Scrolls a board part of the way: 0 is the left end, 1 the right. */
async function scrollTo(page: Page, area: Locator, part: number): Promise<void> {
  const [left, max] = await area.evaluate((el, p) => {
    const room = el.scrollWidth - el.clientWidth;
    el.scrollLeft = Math.round(room * p);
    return [el.scrollLeft, room];
  }, part);
  expect(max).toBeGreaterThan(50);
  expect(left).toBe(Math.round(max * part));
  await settle(page);
}

/** Where a slot is on screen now, by the row and column sent to the server. */
async function slotAt(area: Locator, row: number, col: number): Promise<Point> {
  const slots = await area.locator('[data-battlefield-content] > div:first-child > div')
    .evaluateAll((els) => els.map((el) => {
      const { x, y } = el.getBoundingClientRect();
      return { x, y };
    }));
  const mirrored = await area.getAttribute('data-battlefield-mirrored') === 'true';
  const tops = [...new Set(slots.map((slot) => slot.y))].sort((a, b) => a - b);
  expect(tops).toHaveLength(ROWS);
  const top = tops[mirrored ? ROWS - 1 - row : row];
  return slots.filter((slot) => slot.y === top).sort((a, b) => a.x - b.x)[col];
}

/** Presses a card and returns how far into it the pointer is. */
async function press(page: Page, card: Locator): Promise<Point> {
  const box = (await card.boundingBox())!;
  const at = { x: Math.round(box.x + 12), y: Math.round(box.y + 20) };
  await page.mouse.move(at.x, at.y);
  await settle(page);
  await page.mouse.down();
  return { x: at.x - box.x, y: at.y - box.y };
}

/** Moves until the card's corner is at `to`, give or take the rounding. */
async function carry(page: Page, grab: Point, to: Point): Promise<Point> {
  const pointer = { x: Math.round(to.x + grab.x), y: Math.round(to.y + grab.y) };
  await page.mouse.move(pointer.x, pointer.y, { steps: 12 });
  await settle(page);
  return pointer;
}

async function expectGhostHeld(page: Page, pointer: Point, grab: Point): Promise<void> {
  const origin = await ghost(page).evaluate((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }));
  expect(Math.abs(origin.x - (pointer.x - grab.x)), 'ghost x').toBeLessThan(0.1);
  expect(Math.abs(origin.y - (pointer.y - grab.y)), 'ghost y').toBeLessThan(0.1);
}

async function expectPreview(page: Page, area: Locator, row: number, col: number): Promise<void> {
  const preview = page.locator('[data-drop-preview]');
  await expect(preview).toHaveCount(1);
  const slot = await slotAt(area, row, col);
  const box = (await preview.boundingBox())!;
  expect(Math.abs(box.x - slot.x), 'preview x').toBeLessThan(0.1);
  expect(Math.abs(box.y - slot.y), 'preview y').toBeLessThan(0.1);
}

async function release(page: Page): Promise<unknown[]> {
  await page.mouse.up();
  await settle(page);
  await expect(ghost(page)).toHaveCount(0);
  await expect(page.locator('[data-drop-preview]')).toHaveCount(0);
  return page.evaluate(() => (window as LayoutWindow).layoutHarness.gameCalls
    .filter(([name]) => name === 'moveCard')
    .map(([, params]) => {
      const { targetPlayerId, targetZone, x, y } = params as Record<string, unknown>;
      return { targetPlayerId, targetZone, x, y };
    }));
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page, { players: 4, busyStack: true });
});

for (const [name, part, row, col] of [
  ['Lion\'s Eye Diamond', 0, 1, 4],
  ['Lion\'s Eye Diamond', 0.5, 1, 4],
  ['Lion\'s Eye Diamond', 1, 1, 4],
  ['Exotic Orchard', 1, 2, 7],
] as const) {
  test(`${name} lands one column over with the board scrolled ${part * 100}%`, async ({ page }) => {
    const area = board(page, ALEX);
    await scrollTo(page, area, part);
    const grab = await press(page, cardOn(area, name));
    const pointer = await carry(page, grab, await slotAt(area, row, col));
    await expectGhostHeld(page, pointer, grab);
    await expectPreview(page, area, row, col);
    expect(await release(page)).toEqual([{ targetPlayerId: ALEX, targetZone: 'table', x: col * 3, y: row }]);
  });
}

for (const part of [0, 1]) {
  test(`a tapped card lands where its upright card would, with the board scrolled ${part * 100}%`, async ({ page }) => {
    const area = board(page, ALEX);
    await scrollTo(page, area, part);
    const card = cardOn(area, 'Command Tower, tapped');
    const turned = (await card.boundingBox())!;
    expect(turned.width).toBeGreaterThan(turned.height);
    const held = await press(page, card);
    // It turned about its middle, so upright its sides swap.
    const inset = (turned.width - turned.height) / 2;
    const grab = { x: held.x - inset, y: held.y + inset };
    const pointer = await carry(page, grab, await slotAt(area, 1, 4));
    await expectGhostHeld(page, pointer, grab);
    await expectPreview(page, area, 1, 4);
    expect(await release(page)).toEqual([{ targetPlayerId: ALEX, targetZone: 'table', x: 12, y: 1 }]);
  });
}

test('wheeling the board under a held card moves the preview, not the card', async ({ page }) => {
  const area = board(page, ALEX);
  await scrollTo(page, area, 0);
  const grab = await press(page, cardOn(area, 'Lion\'s Eye Diamond'));
  const slot = await slotAt(area, 2, 4);
  const pointer = await carry(page, grab, slot);
  await expectPreview(page, area, 2, 4);

  await page.mouse.wheel(0, Math.round((await slotAt(area, 2, 5)).x - slot.x));
  await settle(page);
  expect(await area.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await expectGhostHeld(page, pointer, grab);
  await expectPreview(page, area, 2, 5);
  // Stomping Ground is already there, so the card goes second in its pile.
  expect(await release(page)).toEqual([{ targetPlayerId: ALEX, targetZone: 'table', x: 16, y: 2 }]);
});

test('a card pressed before the board scrolls stays under the pointer where it was pressed', async ({ page }) => {
  const area = board(page, ALEX);
  await scrollTo(page, area, 0);
  const grab = await press(page, cardOn(area, 'Lion\'s Eye Diamond'));
  await page.mouse.wheel(0, 60);
  await settle(page);
  expect(await area.evaluate((el) => el.scrollLeft)).toBe(60);
  const pointer = await carry(page, grab, await slotAt(area, 1, 4));
  await expectGhostHeld(page, pointer, grab);
  await expectPreview(page, area, 1, 4);
  expect(await release(page)).toEqual([{ targetPlayerId: ALEX, targetZone: 'table', x: 12, y: 1 }]);
});

test('a card from a scrolled board lands where it is shown on a scrolled, mirrored board', async ({ page }) => {
  const own = board(page, ALEX);
  const other = board(page, KESS);
  await expect(other).toHaveAttribute('data-battlefield-mirrored', 'true');
  await scrollTo(page, own, 1);
  await scrollTo(page, other, 1);
  const grab = await press(page, cardOn(own, 'Exotic Orchard'));
  const pointer = await carry(page, grab, await slotAt(other, 0, 4));
  await expectGhostHeld(page, pointer, grab);
  await expectPreview(page, other, 0, 4);
  expect(await release(page)).toEqual([{ targetPlayerId: KESS, targetZone: 'table', x: 12, y: 0 }]);
});

for (const [zone, index] of [['hand', 4], ['stack', 1]] as const) {
  test(`a card from a scrolled board joins the ${zone} at the pointer`, async ({ page }) => {
    const area = board(page, ALEX);
    await scrollTo(page, area, 1);
    const grab = await press(page, cardOn(area, 'Exotic Orchard'));
    const cards = page.locator(`[data-card][data-zone="${zone}"]`);
    // The hand counts the cards whose middle is left of the pointer. The stack
    // takes the nearest top edge.
    const box = (await cards.nth(zone === 'hand' ? index - 1 : index).boundingBox())!;
    const at = { x: box.x + box.width / 2 + 4, y: box.y + (zone === 'hand' ? 20 : 1) };
    const pointer = await carry(page, grab, { x: at.x - grab.x, y: at.y - grab.y });
    await expectGhostHeld(page, pointer, grab);
    await expect(page.locator('[data-drop-preview]')).toHaveCount(0);
    expect(await release(page)).toEqual([{ targetPlayerId: ALEX, targetZone: zone, x: index, y: 0 }]);
  });
}

test('a hand card goes to the graveyard it is released on, even before the board has redrawn @smoke', async ({ page }) => {
  const hand = page.locator('[data-card][data-zone="hand"]');
  const grave = (await page.getByTestId('board-tray').getByRole('button', { name: /^Graveyard,/ }).boundingBox())!;
  const pointerId = page.evaluate(() => new Promise<number>((resolve) => {
    window.addEventListener('pointerdown', (event) => resolve(event.pointerId), { capture: true, once: true });
  }));
  const grab = await press(page, hand.first());
  const other = (await hand.nth(2).boundingBox())!;
  await carry(page, grab, other);
  await expect(ghost(page)).toHaveCount(1);

  // Both events in one task, so React can't render between them.
  await page.evaluate(({ id, x, y }) => {
    for (const type of ['pointermove', 'pointerup']) {
      window.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, cancelable: true,
      }));
    }
  }, { id: await pointerId, x: grave.x + grave.width / 2, y: grave.y + grave.height / 2 });
  expect(await release(page)).toEqual([{ targetPlayerId: ALEX, targetZone: 'grave', x: 0, y: 0 }]);
});

test('Escape or a drop outside every zone sends nothing from a scrolled board', async ({ page }) => {
  const area = board(page, ALEX);
  await scrollTo(page, area, 1);
  const card = cardOn(area, 'Exotic Orchard');
  let grab = await press(page, card);
  await carry(page, grab, await slotAt(area, 2, 7));
  await expectPreview(page, area, 2, 7);
  await page.keyboard.press('Escape');
  await expect(ghost(page)).toHaveCount(0);
  expect(await release(page)).toEqual([]);

  grab = await press(page, card);
  const pointer = await carry(page, grab, { x: 1 - grab.x, y: 1 - grab.y });
  await expectGhostHeld(page, pointer, grab);
  expect(await release(page)).toEqual([]);
});
