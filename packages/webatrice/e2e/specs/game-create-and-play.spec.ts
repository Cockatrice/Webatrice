import { resolve } from 'node:path';

import { expect, test } from '../fixtures/test';

import { GamePage } from '../pages';
import { registerAndJoinFirstRoom } from '../fixtures/flows';
import { randomSuffix } from '../fixtures/users';

// Heavy two-context flow: host creates a game, joiner joins, both load
// the same minimal deck, both ready up, the active player draws, plays
// a card and ends the turn, then both leave. This migration-safety flow
// exercises Webatrice UI, Sockatrice protocol and Datatrice reducers
// against real Servatrice.
//
// Per-test timeout override (180s); do NOT raise the global timeout —
// fast specs must keep failing fast.

const DECK_PATH = resolve(__dirname, '..', 'fixtures', 'decks', 'forest-60.cod');

test('two clients create+join, load decks, draw, play, end turn', async ({ newContext }) => {
  test.setTimeout(180_000);
  const hostCtx = await newContext();
  const joinerCtx = await newContext();

  const hostPage = await hostCtx.newPage();
  const joinerPage = await joinerCtx.newPage();

  const [host, joiner] = await Promise.all([
    registerAndJoinFirstRoom(hostPage),
    registerAndJoinFirstRoom(joinerPage),
  ]);

  const gameDescription = `e2e-${randomSuffix()}`;

  await host.rooms.createGame(gameDescription, { maxPlayers: 2, spectatorsAllowed: true });
  const hostGame = new GamePage(hostPage);
  await joiner.rooms.joinGame(gameDescription);
  const joinerGame = new GamePage(joinerPage);
  await Promise.all([
    hostGame.deckSelect.waitForOpen(),
    joinerGame.deckSelect.waitForOpen(),
  ]);

  const info = await joinerGame.deckSelect.openLobbyGameInfo();
  await expect(info.getByRole('heading', { name: gameDescription })).toBeVisible();
  await expect(info.getByText(/^2 of 2 taken$/)).toBeVisible();
  await expect(info.getByText(/^registered players$/i)).toBeVisible();
  await info.getByRole('button', { name: /^close$/i }).last().click();
  await expect(info).toBeHidden();

  await Promise.all([
    (async () => {
      await hostGame.deckSelect.loadDeckFile(DECK_PATH);
      await hostGame.deckSelect.submitDeck();
    })(),
    (async () => {
      await joinerGame.deckSelect.loadDeckFile(DECK_PATH);
      await joinerGame.deckSelect.submitDeck();
    })(),
  ]);

  await Promise.all([
    hostGame.deckSelect.setReady(),
    joinerGame.deckSelect.setReady(),
  ]);

  await Promise.all([
    hostGame.waitForBoard(),
    joinerGame.waitForBoard(),
  ]);

  // Either participant can pass, but only the active player can advance a phase.
  await expect.poll(async () => (await hostGame.canAdvancePhase()) !== (await joinerGame.canAdvancePhase()), {
    timeout: 15_000,
  }).toBe(true);
  const hostActive = await hostGame.canAdvancePhase();
  const [active, waiting] = hostActive ? [hostGame, joinerGame] : [joinerGame, hostGame];

  const libraryBefore = await waiting.zoneStackCount('deck', waiting.opponentBoard);
  await active.drawCard();
  await expect.poll(() => waiting.zoneStackCount('deck', waiting.opponentBoard), { timeout: 15_000 })
    .toBe(libraryBefore - 1);

  await active.playCardFromHand('Forest');
  const played = waiting.cardsOnBoard(waiting.opponentBoard);
  await expect(played).toBeVisible({ timeout: 15_000 });
  await expect(played).toHaveAccessibleName('Forest');

  await active.endTurn();
  await expect.poll(() => Promise.all([active.canAdvancePhase(), waiting.canAdvancePhase()]), {
    timeout: 15_000,
  }).toEqual([false, true]);
  // The first count can pass before the opponent sees a duplicate draw.
  expect(await waiting.zoneStackCount('deck', waiting.opponentBoard)).toBe(libraryBefore - 1);

  await hostGame.leaveGame();

  // Host leaving drops the game to one player; Servatrice reverts it to
  // lobby state and the joiner's DeckSelectDialog re-opens (expected —
  // mirrors desktop). The joiner leaves via that dialog's Leave Game button.
  await joinerGame.deckSelect.waitForOpen();
  await joinerGame.deckSelect.leaveGame();
  await expect(joinerGame.container).toBeHidden({ timeout: 30_000 });
});
