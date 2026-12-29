import { resolve } from 'node:path';

import type { BrowserContext, Page } from '@playwright/test';

import { registerAndJoinFirstRoom } from '../fixtures/flows';
import { expect, test } from '../fixtures/test';
import { randomSuffix } from '../fixtures/users';
import { GamePage } from '../pages';

const FOREST_DECK = resolve(__dirname, '..', 'fixtures', 'decks', 'forest-60.cod');

const battlefieldOf = (page: Page, name: string) => page.getByRole('listbox', { name: new RegExp(`^${name}'s battlefield`) });

const gameChat = (page: Page) => page.getByRole('combobox', { name: 'Game chat message' });

async function concedeByKeyboard(page: Page) {
  await page.keyboard.press('F2');
  await expect(page.getByRole('dialog', { name: /concede/i }).getByRole('button', { name: 'Yes', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
}

async function startGame(newContext: () => Promise<BrowserContext>, seats: number) {
  const pages = await Promise.all(Array.from({ length: seats }, async () => (await newContext()).newPage()));
  const sessions = await Promise.all(pages.map((page) => registerAndJoinFirstRoom(page)));
  const games = pages.map((page) => new GamePage(page));
  const description = `concede-${randomSuffix()}`;
  await sessions[0].rooms.createGame(description, { maxPlayers: seats });
  for (const { rooms } of sessions.slice(1)) {
    await rooms.joinGame(description);
  }
  await Promise.all(games.map((game) => game.loadDeck(FOREST_DECK)));
  await Promise.all(games.map((game) => game.setReady()));
  await Promise.all(games.map((game) => game.waitForBoard()));
  return { pages, names: sessions.map(({ user }) => user.username) };
}

test('a battlefield that goes when its player concedes passes focus to one that stays', async ({ newContext }) => {
  test.setTimeout(180_000);
  const { pages, names } = await startGame(newContext, 3);
  const [conceding, watching, chatting] = pages;
  await expect(battlefieldOf(conceding, names[0])).toBeFocused();
  await battlefieldOf(watching, names[0]).focus();
  await gameChat(chatting).focus();

  await concedeByKeyboard(conceding);
  for (const page of pages) {
    await expect(battlefieldOf(page, names[0])).toHaveCount(0);
  }
  await expect.soft(conceding.locator('[data-battlefield-owner]:focus')).toHaveCount(1);
  await expect.soft(battlefieldOf(watching, names[1])).toBeFocused();
  await expect(gameChat(chatting)).toBeFocused();
});

test('conceding into the lobby leaves focus on the lobby, or in the chat being typed', async ({ newContext }) => {
  test.setTimeout(180_000);
  const { pages: [conceding, chatting], names } = await startGame(newContext, 2);
  await expect(battlefieldOf(conceding, names[0])).toBeFocused();
  await gameChat(chatting).focus();

  await concedeByKeyboard(conceding);
  for (const page of [conceding, chatting]) {
    await expect(page.getByTestId('game-lobby')).toBeVisible();
  }
  await expect(gameChat(chatting)).toBeFocused();
  await expect(conceding.getByRole('main')).toBeFocused();
});
