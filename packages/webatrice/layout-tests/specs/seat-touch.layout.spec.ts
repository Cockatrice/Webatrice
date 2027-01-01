import { expect, test, type Locator, type Page } from '@playwright/test';

import { openHarness, settle, type LayoutWindow } from '../fixtures/harness';

// Alex sits at the bottom, Sam above.
const ALEX = 1;
const SAM = 2;

interface Point { x: number; y: number }

interface Fingers {
  down: (id: number, at: Point) => Promise<void>;
  move: (id: number, to: Point) => Promise<void>;
  up: (id: number) => Promise<void>;
  /** The browser takes the touch over, as it does to scroll. */
  cancel: (id: number) => Promise<void>;
}

/** Chromium's own touches, so its hit testing, capture and ids are real. */
async function browserFingers(page: Page): Promise<Fingers> {
  const session = await page.context().newCDPSession(page);
  const held = new Map<number, Point>();
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', touches: [number, Point][]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: touches.map(([id, at]) => ({ id, ...at })) });
  // A start or move lists every finger that is down. An end names just the one that lifts.
  const place = (type: 'touchStart' | 'touchMove') => async (id: number, at: Point) => {
    held.set(id, at);
    await send(type, [...held]);
  };
  return {
    down: place('touchStart'),
    move: place('touchMove'),
    up: async (id) => {
      await send('touchEnd', [[id, held.get(id)!]]);
      held.delete(id);
    },
    // It can only cancel them all.
    cancel: async () => {
      await send('touchCancel', []);
      held.clear();
    },
  };
}

/** Events made in the page, for browsers that can't be sent several touches and for cancelling just one. */
function pageFingers(page: Page): Fingers {
  const held = new Map<number, { at: Point; primary: boolean }>();
  const send = async (type: string, id: number) => {
    const { at, primary } = held.get(id)!;
    await page.evaluate(({ type: name, id: pointerId, at: { x, y }, primary: isPrimary }) => {
      const touched = (window as typeof window & { touched?: Map<number, Element> }).touched ??= new Map();
      if (name === 'pointerdown') {
        touched.set(pointerId, document.elementFromPoint(x, y)!);
      }
      const target = touched.get(pointerId)!;
      (target.isConnected ? target : document).dispatchEvent(new PointerEvent(name, {
        pointerId, isPrimary, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true,
        button: name === 'pointermove' ? -1 : 0, buttons: name === 'pointerup' || name === 'pointercancel' ? 0 : 1,
      }));
      // The browser's mouse has a low id of its own.
    }, { type, id: id + 100, at, primary });
  };
  const end = (type: string) => async (id: number) => {
    await send(type, id);
    held.delete(id);
  };
  return {
    down: async (id, at) => {
      held.set(id, { at, primary: held.size === 0 });
      await send('pointerdown', id);
    },
    move: async (id, to) => {
      held.get(id)!.at = to;
      await send('pointermove', id);
    },
    up: end('pointerup'),
    cancel: end('pointercancel'),
  };
}

const ghosts = (page: Page) => page.locator('[data-drag-ghost]');
const handCard = (page: Page, index: number) => page.locator('[data-card][data-zone="hand"]').nth(index);
const boardCard = (page: Page, playerId: number, index: number) =>
  page.locator(`[data-battlefield-owner="${playerId}"] [data-card]`).nth(index);
const idOf = async (card: Locator) => Number(await card.getAttribute('data-card-id'));

async function grip(card: Locator): Promise<Point> {
  const box = (await card.boundingBox())!;
  return { x: Math.round(box.x + 12), y: Math.round(box.y + 14) };
}

async function middleOfBoard(page: Page): Promise<Point> {
  const box = (await page.locator(`[data-battlefield-owner="${ALEX}"]`).boundingBox())!;
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

const away = ({ x, y }: Point, by: number): Point => ({ x: x + by, y: y - by });

const moves = (page: Page) => page.evaluate(() => (window as LayoutWindow).layoutHarness.gameCalls
  .filter(([name]) => name === 'moveCard')
  .map(([, params]) => {
    const { startZone, targetZone, cardsToMove } = params as
      { startZone: string; targetZone: string; cardsToMove: { card: { cardId: number }[] } };
    return [startZone, targetZone, ...cardsToMove.card.map(({ cardId }) => cardId)];
  }));

let fingers: Fingers;

test.use({ hasTouch: true });

test.beforeEach(async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page, { players: 2 });
  fingers = browserName === 'chromium' ? await browserFingers(page) : pageFingers(page);
});

/** One finger on its own still drags a card to the board. */
async function expectNextDrag(page: Page, card: Locator): Promise<void> {
  const before = (await moves(page)).length;
  const id = await idOf(card);
  await fingers.down(9, await grip(card));
  await fingers.move(9, await middleOfBoard(page));
  await settle(page);
  await expect(ghosts(page)).toHaveCount(1);
  await fingers.up(9);
  await settle(page);
  expect((await moves(page)).slice(before)).toEqual([['hand', 'table', id]]);
  await expect(ghosts(page)).toHaveCount(0);
}

for (const [stage, distance] of [['press', 2], ['drag', 60]] as const) {
  for (const [whose, owner, end] of [
    ['another of my cards', ALEX, 'up'],
    ['another of my cards', ALEX, 'cancel'],
    ['a card I can\'t move', SAM, 'up'],
  ] as const) {
    test(`a second finger on ${whose} during a ${stage}, ended by ${end}, leaves the first card in hand`, async ({ page }) => {
      if (end === 'cancel') {
        fingers = pageFingers(page);
      }
      const card = handCard(page, 0);
      const id = await idOf(card);
      const from = await grip(card);
      await fingers.down(1, from);
      await fingers.move(1, away(from, distance));
      const other = await grip(boardCard(page, owner, 0));
      await fingers.down(2, other);
      await fingers.move(2, away(other, -40));
      await settle(page);
      await expect(ghosts(page)).toHaveCount(stage === 'drag' ? 1 : 0);
      await fingers[end](2);
      await settle(page);
      await expect(ghosts(page)).toHaveCount(stage === 'drag' ? 1 : 0);
      expect(await moves(page)).toEqual([]);

      await fingers.move(1, await middleOfBoard(page));
      await settle(page);
      await fingers.up(1);
      await settle(page);
      expect(await moves(page)).toEqual([['hand', 'table', id]]);
      await expectNextDrag(page, handCard(page, 1));
    });
  }

  test(`lifting the first finger ends its ${stage} while a second still holds another card`, async ({ page }) => {
    const card = handCard(page, 0);
    const id = await idOf(card);
    const from = await grip(card);
    const to = stage === 'drag' ? await middleOfBoard(page) : away(from, distance);
    await fingers.down(1, from);
    await fingers.move(1, to);
    const other = await grip(handCard(page, 2));
    await fingers.down(2, other);
    await fingers.up(1);
    await settle(page);
    const sent = stage === 'drag' ? [['hand', 'table', id]] : [];
    expect(await moves(page)).toEqual(sent);

    await fingers.move(2, await middleOfBoard(page));
    await settle(page);
    await expect(ghosts(page)).toHaveCount(0);
    await fingers.up(2);
    await settle(page);
    expect(await moves(page)).toEqual(sent);
    await expectNextDrag(page, handCard(page, 1));
  });

  test(`the browser taking the first finger away cancels its ${stage}`, async ({ page }) => {
    const from = await grip(handCard(page, 0));
    await fingers.down(1, from);
    await fingers.move(1, away(from, distance));
    await fingers.cancel(1);
    await settle(page);
    await expect(ghosts(page)).toHaveCount(0);
    expect(await moves(page)).toEqual([]);
    await expectNextDrag(page, handCard(page, 1));
  });
}

test('a card that can\'t be moved stays put when a second finger presses one that can', async ({ page }) => {
  const from = await grip(boardCard(page, SAM, 0));
  await fingers.down(1, from);
  const other = await grip(handCard(page, 0));
  await fingers.down(2, other);
  await fingers.move(1, await middleOfBoard(page));
  await settle(page);
  await expect(ghosts(page)).toHaveCount(0);
  await fingers.up(1);
  await fingers.up(2);
  await settle(page);
  expect(await moves(page)).toEqual([]);
  await expectNextDrag(page, handCard(page, 1));
});

test('a finger already resting elsewhere neither starts nor ends a drag', async ({ page }) => {
  const rest = await grip(page.getByRole('button', { name: /^pass turn/i }).first());
  await fingers.down(1, rest);
  const card = handCard(page, 0);
  const id = await idOf(card);
  await fingers.down(2, await grip(card));
  await fingers.move(1, away(rest, 8));
  await settle(page);
  await expect(ghosts(page)).toHaveCount(0);
  await fingers.move(2, await middleOfBoard(page));
  await settle(page);
  await fingers.up(1);
  await settle(page);
  await expect(ghosts(page)).toHaveCount(1);
  await fingers.up(2);
  await settle(page);
  expect(await moves(page)).toEqual([['hand', 'table', id]]);
});

test('a touch during a mouse drag of several cards leaves them all in hand', async ({ page }) => {
  const cards = [handCard(page, 0), handCard(page, 1)];
  const ids = await Promise.all(cards.map(idOf));
  await cards[0].click({ position: { x: 12, y: 14 } });
  await cards[1].click({ position: { x: 12, y: 14 }, modifiers: ['Control'] });
  const from = await grip(cards[0]);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y - 60, { steps: 4 });
  await settle(page);
  await expect(ghosts(page)).toHaveCount(2);

  const other = await grip(handCard(page, 3));
  await fingers.down(1, other);
  await fingers.move(1, away(other, 50));
  await fingers.up(1);
  await settle(page);
  await expect(ghosts(page)).toHaveCount(2);
  expect(await moves(page)).toEqual([]);

  const to = await middleOfBoard(page);
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await settle(page);
  await page.mouse.up();
  await settle(page);
  expect((await moves(page)).flatMap(([, , ...sent]) => sent).sort()).toEqual([...ids].sort());
});

test('the right button during a left-button drag leaves the card in hand', async ({ page }) => {
  const card = handCard(page, 0);
  const id = await idOf(card);
  const from = await grip(card);
  const to = await middleOfBoard(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await settle(page);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(to.x + 20, to.y, { steps: 3 });
  await page.mouse.up({ button: 'right' });
  await settle(page);
  await expect(ghosts(page)).toHaveCount(1);
  expect(await moves(page)).toEqual([]);

  await page.mouse.move(to.x, to.y, { steps: 3 });
  await page.mouse.up();
  await settle(page);
  await expect(ghosts(page)).toHaveCount(0);
  expect(await moves(page)).toEqual([['hand', 'table', id]]);
});

/** Keeps the next release from the app, as if the browser never sent it. */
const loseNextRelease = (page: Page) => page.evaluate(() => {
  document.documentElement.addEventListener('pointerup', (e) => e.stopPropagation(), { capture: true, once: true });
});

for (const [stage, distance] of [['press', 2], ['drag', 60]] as const) {
  for (const pointer of ['mouse', 'touch'] as const) {
    test(`after a ${stage} loses its release, the next ${pointer} drag takes its own card`, async ({ page }) => {
      const hand = pointer === 'touch' ? fingers : {
        down: async (_id: number, at: Point) => {
          await page.mouse.move(at.x, at.y);
          await page.mouse.down();
        },
        move: (_id: number, to: Point) => page.mouse.move(to.x, to.y, { steps: 4 }),
        up: () => page.mouse.up(),
      };
      const from = await grip(handCard(page, 0));
      await hand.down(1, from);
      await hand.move(1, away(from, distance));
      await loseNextRelease(page);
      await hand.up(1);
      await settle(page);
      await expect(ghosts(page)).toHaveCount(stage === 'drag' ? 1 : 0);

      const next = handCard(page, 1);
      const id = await idOf(next);
      await hand.down(2, await grip(next));
      await hand.move(2, await middleOfBoard(page));
      await settle(page);
      await hand.up(2);
      await settle(page);
      await expect(ghosts(page)).toHaveCount(0);
      expect(await moves(page)).toEqual([['hand', 'table', id]]);
    });
  }
}
