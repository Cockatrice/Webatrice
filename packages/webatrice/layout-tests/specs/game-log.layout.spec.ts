import { create, setExtension, toBinary } from '@bufbuild/protobuf';
import { expect, test, type Page } from '@playwright/test';

import { openHarness, settle } from '../fixtures/harness';

// One line a second, past the 1,000 the log keeps. Going forward in the replay adds lines and going back draws them all again.
const SECONDS = 1200;

async function longReplay(): Promise<Buffer> {
  // Playwright compiles specs to CommonJS, and this package is ESM only.
  const {
    Event_GameSay_ext, Event_GameSaySchema, GameEventContainerSchema, GameEventSchema, GameReplaySchema, ServerInfo_GameSchema,
  } = await import('@cockatrice/sockatrice/generated');
  const eventList = Array.from({ length: SECONDS + 1 }, (_, second) => {
    const event = create(GameEventSchema, { playerId: 0 });
    const message = `line ${second} ${'some words '.repeat(second % 6)}`;
    setExtension(event, Event_GameSay_ext, create(Event_GameSaySchema, { message }));
    return create(GameEventContainerSchema, { secondsElapsed: second, eventList: [event] });
  });
  const gameInfo = create(ServerInfo_GameSchema, { gameId: 7, description: 'A long game' });
  return Buffer.from(toBinary(GameReplaySchema, create(GameReplaySchema, { gameInfo, eventList, durationSeconds: SECONDS })));
}

const gameLog = (page: Page) => page.getByTestId('game-log').getByRole('log');

const lastLine = (page: Page) => gameLog(page).evaluate((log) => {
  const newest = log.lastElementChild!.lastElementChild!;
  return Number(/line (\d+)/.exec(newest.textContent!)?.[1]);
});

/** The first line in view, and how far it is from the top. */
const reading = (page: Page) => gameLog(page).evaluate((log) => {
  const { top } = log.getBoundingClientRect();
  const row = [...log.firstElementChild!.children].find((line) => line.getBoundingClientRect().bottom > top + 1)!;
  return { line: Number(/line (\d+)/.exec(row.textContent!)?.[1]), y: row.getBoundingClientRect().top - top };
});

const distanceOf = (page: Page, line: number) => gameLog(page).evaluate((log, wanted) => {
  const row = [...log.firstElementChild!.children].find((each) => each.textContent!.includes(`line ${wanted} `))!;
  return row.getBoundingClientRect().top - log.getBoundingClientRect().top;
}, line);

const fromNewest = (page: Page) => gameLog(page).evaluate((log) => log.scrollHeight - log.clientHeight - log.scrollTop);

async function scrollToMiddle(page: Page) {
  await gameLog(page).evaluate((log) => {
    log.scrollTop = log.scrollHeight / 2;
  });
  await settle(page);
}

/** Presses a key on the timeline and waits for the log to end at this line. */
async function seek(page: Page, key: string, last: number, times = 1) {
  const timeline = page.getByTestId('replay-timeline');
  for (let i = 0; i < times; i++) {
    await timeline.press(key);
  }
  await expect.poll(() => lastLine(page)).toBe(last);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarness(page, { route: 'replays' });
  await page.getByTestId('replay-watch-file').setInputFiles({
    name: 'long.cor', mimeType: 'application/octet-stream', buffer: await longReplay(),
  });
  await seek(page, 'End', SECONDS - 1);
});

test('going back a second in a replay keeps the player where they were reading', { tag: '@smoke' }, async ({ page }) => {
  await scrollToMiddle(page);
  let before = await reading(page);
  await seek(page, 'ArrowLeft', SECONDS - 2);
  await settle(page);
  // The same place shows a line or two earlier, as a full log now begins one line earlier.
  expect(Math.abs((await reading(page)).line - before.line)).toBeLessThanOrEqual(3);

  // Again with older lines still shown above the full log. Those go when it is drawn again.
  await seek(page, 'PageDown', SECONDS - 32, 3);
  await seek(page, 'ArrowRight', SECONDS - 2, 30);
  await scrollToMiddle(page);
  before = await reading(page);
  await seek(page, 'ArrowLeft', SECONDS - 3);
  await settle(page);
  expect(Math.abs((await reading(page)).line - before.line)).toBeLessThanOrEqual(3);
});

test('a full log holds the line being read, or follows the newest, while its oldest lines go', async ({ page }) => {
  await seek(page, 'PageDown', SECONDS - 121, 12);
  await seek(page, 'ArrowRight', SECONDS - 66, 55);
  expect(await fromNewest(page)).toBeLessThan(2);

  await scrollToMiddle(page);
  const { line, y } = await reading(page);
  await seek(page, 'ArrowRight', SECONDS - 11, 55);
  await settle(page);
  expect(Math.abs(await distanceOf(page, line) - y)).toBeLessThan(2);
});

test('a full log keeps the line being read while another tab covers it', async ({ page }) => {
  await seek(page, 'PageDown', SECONDS - 61, 6);
  await scrollToMiddle(page);
  const { line, y } = await reading(page);
  await page.getByRole('tab', { name: /^Players/ }).click();
  await expect(gameLog(page)).toBeHidden();
  await page.getByTestId('replay-timeline').press('ArrowRight');
  for (let i = 0; i < 54; i++) {
    await page.keyboard.press('ArrowRight');
  }
  await page.getByRole('tab', { name: 'Log' }).click();
  await expect.poll(() => lastLine(page)).toBe(SECONDS - 6);
  await settle(page);
  expect(Math.abs(await distanceOf(page, line) - y)).toBeLessThan(2);
});
