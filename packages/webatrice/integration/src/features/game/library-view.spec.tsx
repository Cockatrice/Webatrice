import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';
import { describe, expect, it, vi } from 'vitest';

import { games } from '@cockatrice/datatrice';
import { GameCommands } from '@cockatrice/sockatrice';
import {
  Command_Concede_ext,
  Command_DrawCards_ext,
  Command_DumpZone_ext,
  Command_MoveCard_ext,
  Command_Mulligan_ext,
  Command_RevealCards_ext,
  Command_Shuffle_ext,
  Command_Unconcede_ext,
  Event_DrawCards_ext,
  Event_DrawCardsSchema,
  Event_GameStateChanged_ext,
  Event_MoveCard_ext,
  Event_MoveCardSchema,
  Event_PlayerPropertiesChanged_ext,
  Event_PlayerPropertiesChangedSchema,
  Event_RevealCards_ext,
  Event_RevealCardsSchema,
  Event_Shuffle_ext,
  Event_ShuffleSchema,
  Response_ResponseCode,
  Response_DumpZone_ext,
  Response_DumpZoneSchema,
  ServerInfo_CardSchema,
  ServerInfo_ZoneSchema,
} from '@cockatrice/sockatrice/generated';
import { ShortcutProvider } from '@app/feature-widgets/shortcuts';
import { Game } from '@app/features/game';
import { store, connectRaw } from '../../helpers/setup';
import { findAllGameCommands, findLastGameCommand } from '../../helpers/command-capture';
import { buildGameEventMessage, buildResponse, buildResponseMessage, deliverMessage } from '../../helpers/protobuf-builders';
import { renderFeatureScreen, simulateLoggedIn } from '../helpers';
import { buildEventGameJoined, buildEventGameStateChanged, registerGameBoardHooks } from './helpers';
import { testI18n } from '../../../../src/__test-utils__/renderWithProviders';

registerGameBoardHooks();

async function renderBoard(count = 40, hand: string[] = [], players = [1, 2]) {
  connectRaw();
  simulateLoggedIn();
  act(() => {
    store.dispatch(games.Actions.gameJoined({ data: buildEventGameJoined({ gameId: 42, localPlayerId: 1, hostId: 1 }) }));
    const data = buildEventGameStateChanged(players, 1);
    const zones = data.playerList[0].zoneList;
    zones.find((zone) => zone.name === 'deck')!.cardCount = count;
    const cards = zones.find((zone) => zone.name === 'hand')!;
    cards.cardList = hand.map((name, index) => create(ServerInfo_CardSchema, { id: 101 + index, name }));
    cards.cardCount = hand.length;
    store.dispatch(games.Actions.gameStateChanged({ gameId: 42, data }));
  });
  renderFeatureScreen(<ShortcutProvider><Game /></ShortcutProvider>, '/game/42');
  return waitFor(() => {
    const library = screen.getByRole('button', {
      name: testI18n.t('ZoneStack.pile', { zone: testI18n.t('ZoneStack.library'), count }),
    });
    expect(library).toHaveAttribute('data-pile-count', String(count));
    return library;
  });
}

function openViewLibrary(library: HTMLElement) {
  act(() => {
    fireEvent.contextMenu(library, { clientX: 10, clientY: 10 });
  });
  act(() => {
    fireEvent.click(screen.getByRole('menuitem', { name: testI18n.t('ShortcutsTab.action.game.viewLibrary') }));
  });
}

function answerDump(names: string[], first = 0) {
  const { cmdId } = findLastGameCommand(Command_DumpZone_ext);
  act(() => deliverMessage(buildResponseMessage(buildResponse({
    cmdId,
    ext: Response_DumpZone_ext,
    value: create(Response_DumpZoneSchema, {
      zoneInfo: create(ServerInfo_ZoneSchema, {
        name: 'deck',
        type: 2,
        cardCount: games.Selectors.getZone(store.getState(), 42, 1, 'deck')!.cardCount,
        cardList: names.map((name, id) => create(ServerInfo_CardSchema, { id: first + id, name })),
      }),
    }),
  }))));
}

function isLibraryHeading(name: string): boolean {
  return name.startsWith(testI18n.t('ZoneViewTitle.library', { player: 'P1' }));
}

function libraryView(): HTMLElement {
  return screen
    .getByRole('heading', { name: isLibraryHeading })
    .closest<HTMLElement>('.pointer-events-auto.resize')!;
}

function playFaceDown(card: HTMLElement) {
  for (const detail of [1, 2]) {
    fireEvent.pointerDown(card, { button: 0, shiftKey: true });
    fireEvent.pointerUp(card, { button: 0, shiftKey: true });
    fireEvent.click(card, { detail, shiftKey: true });
  }
  fireEvent.doubleClick(card, { detail: 2, shiftKey: true });
}

async function choose(name: string) {
  const menu = within(screen.getAllByRole('menu').at(-1)!);
  fireEvent.click(await menu.findByRole('menuitem', { name }));
}

async function putHandCard(cardId: number, end: string) {
  fireEvent.contextMenu(document.querySelector(`[data-zone="hand"][data-card-id="${cardId}"]`)!);
  await choose('Move to');
  await choose(`${end} of library in random order`);
}

async function openOrderedView(end: string, hand: string[] = [], count = 9) {
  const bottom = end === 'Bottom';
  const library = await renderBoard(count, hand);
  fireEvent.contextMenu(library);
  await choose(`View ${end.toLowerCase()} cards of library...`);
  const input = within(screen.getByRole('dialog', { name: /view .* cards of library/i })).getByRole('spinbutton');
  fireEvent.change(input, { target: { value: '2' } });
  fireEvent.submit(input.closest('form')!);
  answerDump(['A', 'B'], bottom ? count - 2 : 0);
  return screen.getByRole('dialog', { name: /^(Top|Bottom) 2 cards/i });
}

describe('View library', () => {
  it('dumps the whole library and lists the server snapshot', async () => {
    openViewLibrary(await renderBoard());

    const dumps = findAllGameCommands(Command_DumpZone_ext);
    expect(dumps).toHaveLength(1);
    expect(dumps[0].gameId).toBe(42);
    expect(dumps[0].value).toMatchObject({ playerId: 1, zoneName: 'deck', numberCards: -1 });

    answerDump(['Island', 'Ponder']);

    await waitFor(() => expect(libraryView().querySelectorAll('[data-card][data-card-id]')).toHaveLength(2));
    expect(within(libraryView()).getByText('Ponder')).toBeInTheDocument();
  });

  it.each([0, 20_000])('waits for Ctrl+D to settle after %i ms without closing or shuffling the library', async (delay) => {
    openViewLibrary(await renderBoard(3));
    answerDump(['Island', 'Ponder', 'Forest']);
    const view = within(libraryView());
    await waitFor(() => expect(document.querySelector('[aria-modal="true"]')).toBeNull());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      expect(fireEvent.keyDown(window, { key: 'd', code: 'KeyD', ctrlKey: true })).toBe(false);
      act(() => {
        vi.advanceTimersByTime(delay);
      });
    } finally {
      vi.useRealTimers();
    }
    const { cmdId } = findLastGameCommand(Command_DrawCards_ext);
    playFaceDown(view.getByRole('option', { name: 'Ponder' }));
    expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(0);
    expect(findAllGameCommands(Command_Shuffle_ext)).toHaveLength(0);

    act(() => deliverMessage(buildGameEventMessage({
      gameId: 42, playerId: 1, ext: Event_DrawCards_ext,
      value: create(Event_DrawCardsSchema, { number: 1, cards: [create(ServerInfo_CardSchema, { id: 101, name: 'Island' })] }),
    })));
    expect(view.queryByRole('option', { name: 'Island' })).toBeNull();
    playFaceDown(view.getByRole('option', { name: 'Ponder' }));
    expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(0);
    act(() => deliverMessage(buildResponseMessage(buildResponse({ cmdId }))));
    expect(view.getByRole('option', { name: 'Forest' })).toBeInTheDocument();
    expect(findAllGameCommands(Command_Shuffle_ext)).toHaveLength(0);
    playFaceDown(view.getByRole('option', { name: 'Ponder' }));

    const moves = findAllGameCommands(Command_MoveCard_ext);
    expect(moves).toHaveLength(1);
    expect(moves[0].value).toMatchObject({
      startPlayerId: 1, startZone: 'deck', targetPlayerId: 1, targetZone: 'table',
      cardsToMove: { card: [{ cardId: 0, faceDown: true }] }, x: -1, y: 0,
    });
  });

  it.each(['top', 'full'])('discards a %s view on the unnamed shuffle in a mulligan without shuffling again', async (mode) => {
    if (mode === 'top') {
      await openOrderedView('Top', [], 3);
    } else {
      openViewLibrary(await renderBoard(3));
      answerDump(['A', 'B', 'C']);
    }
    const panel = screen.getByRole('dialog');
    expect(within(panel).getByRole('option', { name: 'B' })).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('[aria-modal="true"]')).toBeNull());
    fireEvent.keyDown(window, { key: 'm', code: 'KeyM', ctrlKey: true });
    const prompt = within(screen.getByRole('dialog', { name: 'Draw hand' }));
    fireEvent.change(prompt.getByLabelText('Number of cards'), { target: { value: '1' } });
    fireEvent.click(prompt.getByRole('button', { name: /ok/i }));
    const { cmdId, value } = findLastGameCommand(Command_Mulligan_ext);
    expect(value.number).toBe(1);
    act(() => {
      deliverMessage(buildGameEventMessage({
        gameId: 42, playerId: 1, ext: Event_Shuffle_ext, value: create(Event_ShuffleSchema),
      }));
      deliverMessage(buildGameEventMessage({
        gameId: 42, playerId: 1, ext: Event_DrawCards_ext,
        value: create(Event_DrawCardsSchema, { number: 1, cards: [{ id: 101, name: 'B' }] }),
      }));
      deliverMessage(buildResponseMessage(buildResponse({ cmdId })));
    });
    const deck = games.Selectors.getZone(store.getState(), 42, 1, 'deck')!;
    expect(deck.cardCount).toBe(2);
    expect(deck.revealedCards).toBeUndefined();
    expect(panel).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'B' })).toHaveAttribute('data-zone', 'hand');
    expect(findAllGameCommands(Command_Shuffle_ext)).toHaveLength(0);
    expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(0);
  });

  it('drops only the conceding player’s library view before returning with the same count', async () => {
    const players = [1, 2, 3];
    openViewLibrary(await renderBoard(40, [], players));
    answerDump(['A', 'B']);
    const deck = () => games.Selectors.getZone(store.getState(), 42, 1, 'deck')!;
    const resync = () => deliverMessage(buildGameEventMessage({
      gameId: 42, ext: Event_GameStateChanged_ext, value: buildEventGameStateChanged(players, 1),
    }));
    const setConceded = (playerId: number, conceded: boolean) => deliverMessage(buildGameEventMessage({
      gameId: 42, playerId, ext: Event_PlayerPropertiesChanged_ext,
      value: create(Event_PlayerPropertiesChangedSchema, { playerProperties: { conceded } }),
    }));
    act(() => {
      setConceded(2, true);
      setConceded(2, false);
      resync();
    });
    expect(within(libraryView()).getByRole('option', { name: 'B' })).toBeInTheDocument();

    GameCommands.concede(42);
    act(() => {
      setConceded(1, true);
      deliverMessage(buildResponseMessage(buildResponse({ cmdId: findLastGameCommand(Command_Concede_ext).cmdId })));
    });
    expect(deck().revealedCards).toBeUndefined();
    GameCommands.unconcede(42);
    act(() => {
      setConceded(1, false);
      resync();
      deliverMessage(buildResponseMessage(buildResponse({ cmdId: findLastGameCommand(Command_Unconcede_ext).cmdId })));
    });
    expect(deck().cardCount).toBe(40);
    expect(deck().revealedCards).toBeUndefined();
    expect(screen.queryByRole('option', { name: 'B' })).toBeNull();
    expect(findAllGameCommands(Command_Shuffle_ext)).toHaveLength(0);
  });

  it.each([1, -2])('keeps a selected or random reveal (%i) separate from the open library', async (id) => {
    openViewLibrary(await renderBoard(2));
    answerDump(['Island', 'Ponder']);
    const view = within(libraryView());
    const ponder = view.getByRole('option', { name: 'Ponder' });
    if (id === 1) {
      fireEvent.contextMenu(ponder);
      await choose('Reveal to...');
      await choose(testI18n.t('CardMenu.allPlayers'));
      const { cmdId, value } = findLastGameCommand(Command_RevealCards_ext);
      expect(value.cardId).toEqual([1]);
      act(() => deliverMessage(buildResponseMessage(buildResponse({ cmdId }))));
    }
    act(() => deliverMessage(buildGameEventMessage({
      gameId: 42, playerId: 1, ext: Event_RevealCards_ext,
      value: create(Event_RevealCardsSchema, {
        zoneName: 'deck', cardId: [id], numberOfCards: 1, cards: [{ id: 0, name: 'Ponder' }],
      }),
    })));
    const popup = within(screen.getByRole('dialog', { name: /reveals their library/i }));
    expect(popup.queryByTitle('Island')).toBeNull();
    fireEvent.click(popup.getByRole('button', { name: 'Ponder' }));
    expect(view.getByRole('option', { name: 'Island' })).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(popup.getAllByRole('button', { name: 'Common.action.close' })[0]);
    playFaceDown(view.getByRole('option', { name: 'Ponder' }));
    const moves = findAllGameCommands(Command_MoveCard_ext);
    expect(moves).toHaveLength(1);
    expect(moves[0].value.cardsToMove?.card).toMatchObject([{ cardId: 1, faceDown: true }]);
  });

  it('drags A past the end of a bottom view and plays A at its new position', async () => {
    const panel = await openOrderedView('Bottom');
    const card = (name: string) => within(panel).getByRole('option', { name });
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(new DOMRect(90, 100, 240, 220));
    vi.spyOn(card('A'), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 150, 90, 120));
    vi.spyOn(card('B'), 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 150, 90, 120));
    fireEvent.pointerDown(card('A'), { button: 0, clientX: 140, clientY: 210 });
    fireEvent.pointerMove(window, { clientX: 280, clientY: 210 });
    fireEvent.pointerUp(window, { clientX: 280, clientY: 210 });
    const { cmdId, value } = findLastGameCommand(Command_MoveCard_ext);
    expect(value).toMatchObject({ startZone: 'deck', targetZone: 'deck', cardsToMove: { card: [{ cardId: 7 }] }, x: 9 });
    act(() => {
      deliverMessage(buildGameEventMessage({
        gameId: 42, playerId: 1, ext: Event_MoveCard_ext,
        value: create(Event_MoveCardSchema, {
          startPlayerId: 1, startZone: 'deck', targetPlayerId: 1, position: 7, cardId: 42, newCardId: 42, x: 9,
        }),
      }));
      deliverMessage(buildResponseMessage(buildResponse({ cmdId })));
    });
    expect(card('B')).toHaveAttribute('data-card-id', '7');
    expect(card('A')).toHaveAttribute('data-card-id', '8');
    playFaceDown(card('A'));
    expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(2);
    expect(findLastGameCommand(Command_MoveCard_ext).value.cardsToMove?.card).toMatchObject([{ cardId: 8, faceDown: true }]);
  });

  it.each(['Top', 'Bottom'])('waits for two hand insertions before playing from a %s view', async (end) => {
    const bottom = end === 'Bottom';
    await openOrderedView(end, ['X', 'Y']);
    const option = (name: string) => screen.getByRole('option', { name });
    const deck = () => games.Selectors.getZone(store.getState(), 42, 1, 'deck')!;
    const moves = () => findAllGameCommands(Command_MoveCard_ext);
    await putHandCard(101, end);
    await putHandCard(102, end);
    expect(moves()).toHaveLength(2);
    expect(deck().cardCount).toBe(9);
    for (const [index, cardName] of ['X', 'Y'].entries()) {
      playFaceDown(option('A'));
      expect(moves()).toHaveLength(2);
      const { cmdId } = moves()[index];
      const cardId = 101 + index;
      act(() => {
        deliverMessage(buildGameEventMessage({
          gameId: 42, playerId: 1, ext: Event_MoveCard_ext,
          value: create(Event_MoveCardSchema, {
            startPlayerId: 1, startZone: 'hand', targetPlayerId: 1, targetZone: 'deck', position: -1,
            cardId, newCardId: cardId, cardName, x: bottom ? 9 + index : 0,
          }),
        }));
        deliverMessage(buildResponseMessage(buildResponse({ cmdId })));
      });
    }
    expect(deck().cardCount).toBe(11);
    expect(deck().revealedCards?.map(({ name, id }) => [name, id])).toEqual(bottom
      ? [['A', 7], ['B', 8], ['X', 9], ['Y', 10]]
      : [['Y', 0], ['X', 1], ['A', 2], ['B', 3]]);
    playFaceDown(option('X'));
    expect(moves()).toHaveLength(3);
    expect(moves()[2].value.cardsToMove?.card).toMatchObject([{ cardId: bottom ? 9 : 1, faceDown: true }]);
  });

  it('blocks a stale top position while a random-order selection move and shuffle are in flight', async () => {
    const view = within(await openOrderedView('Top', ['X', 'Y']));
    for (const id of [101, 102]) {
      fireEvent.keyDown(document.querySelector(`[data-zone="hand"][data-card-id="${id}"]`)!, { key: ' ' });
    }
    await putHandCard(101, 'Top');
    const { cmdId, value } = findLastGameCommand(Command_MoveCard_ext);
    expect(value.cardsToMove?.card.map(({ cardId }) => cardId)).toEqual([101, 102]);
    expect(findLastGameCommand(Command_Shuffle_ext).cmdId).toBe(cmdId);
    playFaceDown(view.getByRole('option', { name: 'A' }));
    expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(1);
  });

  it('allows a play during a die roll and a judge move affecting only another seat', async () => {
    const view = within(await openOrderedView('Top'));
    GameCommands.rollDie(42, { sides: 6, count: 1 });
    GameCommands.moveCard(42, {
      startPlayerId: 2, startZone: 'deck', targetPlayerId: 2, targetZone: 'hand',
      cardsToMove: { card: [{ cardId: 0 }] },
    }, 2);
    playFaceDown(view.getByRole('option', { name: 'B' }));
    expect(findLastGameCommand(Command_MoveCard_ext).value).toMatchObject({
      startPlayerId: 1, startZone: 'deck', cardsToMove: { card: [{ cardId: 1, faceDown: true }] },
    });
  });

  it('keeps an outbound play guarded across a new snapshot and allows an immediate retry on rejection', async () => {
    const view = within(await openOrderedView('Top'));
    const play = () => playFaceDown(view.getByRole('option', { name: 'A' }));
    play();
    const { cmdId } = findLastGameCommand(Command_MoveCard_ext);
    const now = performance.now();
    const clock = vi.spyOn(performance, 'now').mockReturnValue(now + 20_000);
    try {
      play();
      act(() => {
        store.dispatch(games.Actions.zoneViewRevealed({
          gameId: 42, playerId: 1, zoneName: 'deck', isReversed: false,
          cards: ['A', 'B'].map((name, id) => create(ServerInfo_CardSchema, { id, name })),
        }));
      });
      play();
      expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(1);
    } finally {
      clock.mockRestore();
    }
    act(() => deliverMessage(buildResponseMessage(buildResponse({
      cmdId, responseCode: Response_ResponseCode.RespContextError,
    }))));
    play();
    expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(2);
    expect(findLastGameCommand(Command_MoveCard_ext).value.cardsToMove?.card).toMatchObject([{ cardId: 0, faceDown: true }]);
  });

  it('allows another play after a rejected insertion without changing positions', async () => {
    const panel = await openOrderedView('Top', ['X']);
    await putHandCard(101, 'Top');
    const { cmdId } = findLastGameCommand(Command_MoveCard_ext);
    act(() => deliverMessage(buildResponseMessage(buildResponse({
      cmdId, responseCode: Response_ResponseCode.RespContextError,
    }))));
    playFaceDown(within(panel).getByRole('option', { name: 'B' }));
    expect(findAllGameCommands(Command_MoveCard_ext)).toHaveLength(2);
    expect(findLastGameCommand(Command_MoveCard_ext).value.cardsToMove?.card).toMatchObject([{ cardId: 1, faceDown: true }]);
  });

  it('shuffles on close and drops the snapshot from the store', async () => {
    openViewLibrary(await renderBoard());
    answerDump(['Island']);
    await waitFor(() => expect(libraryView()).toBeInTheDocument());

    act(() => {
      fireEvent.click(within(libraryView()).getByRole('button', { name: testI18n.t('ZoneViewPanel.close') }));
    });

    const shuffles = findAllGameCommands(Command_Shuffle_ext);
    expect(shuffles).toHaveLength(1);
    expect(shuffles[0].value).toMatchObject({ zoneName: 'deck', start: 0, end: -1 });
    expect(games.Selectors.getZone(store.getState(), 42, 1, 'deck')?.revealedCards ?? []).toEqual([]);
    expect(screen.queryByRole('heading', { name: isLibraryHeading })).not.toBeInTheDocument();
  });
});
