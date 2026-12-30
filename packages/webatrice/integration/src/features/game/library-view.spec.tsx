import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';
import { describe, expect, it, vi } from 'vitest';

import { games } from '@cockatrice/datatrice';
import {
  Command_DumpZone_ext,
  Command_MoveCard_ext,
  Command_RevealCards_ext,
  Command_Shuffle_ext,
  Event_DrawCards_ext,
  Event_DrawCardsSchema,
  Event_MoveCard_ext,
  Event_MoveCardSchema,
  Event_RevealCards_ext,
  Event_RevealCardsSchema,
  Response_ResponseCode,
  Response_DumpZone_ext,
  Response_DumpZoneSchema,
  ServerInfo_CardSchema,
  ServerInfo_ZoneSchema,
} from '@cockatrice/sockatrice/generated';
import { Game } from '@app/features/game';
import { store, connectRaw } from '../../helpers/setup';
import { findAllGameCommands, findLastGameCommand } from '../../helpers/command-capture';
import { buildGameEventMessage, buildResponse, buildResponseMessage, deliverMessage } from '../../helpers/protobuf-builders';
import { renderFeatureScreen } from '../helpers';
import { buildEventGameJoined, buildEventGameStateChanged, registerGameBoardHooks } from './helpers';
import { testI18n } from '../../../../src/__test-utils__/renderWithProviders';

registerGameBoardHooks();

async function renderBoard(count = 40, hand: string[] = []) {
  connectRaw();
  renderFeatureScreen(<Game />);
  act(() => {
    store.dispatch(games.Actions.gameJoined({ data: buildEventGameJoined({ gameId: 42, localPlayerId: 1, hostId: 1 }) }));
    const data = buildEventGameStateChanged([1, 2], 1);
    const zones = data.playerList[0].zoneList;
    zones.find((zone) => zone.name === 'deck')!.cardCount = count;
    const cards = zones.find((zone) => zone.name === 'hand')!;
    cards.cardList = hand.map((name, index) => create(ServerInfo_CardSchema, { id: 101 + index, name }));
    cards.cardCount = hand.length;
    store.dispatch(games.Actions.gameStateChanged({ gameId: 42, data }));
  });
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

async function openOrderedView(end: string, hand: string[] = []) {
  const bottom = end === 'Bottom';
  const library = await renderBoard(9, hand);
  fireEvent.contextMenu(library);
  await choose(`View ${end.toLowerCase()} cards of library...`);
  const input = within(screen.getByRole('dialog', { name: /view .* cards of library/i })).getByRole('spinbutton');
  fireEvent.change(input, { target: { value: '2' } });
  fireEvent.submit(input.closest('form')!);
  answerDump(['A', 'B'], bottom ? 7 : 0);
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

  it('sends the new top position once after drawing the first card from an open view', async () => {
    openViewLibrary(await renderBoard());
    answerDump(['Island', 'Ponder']);
    await waitFor(() => expect(within(libraryView()).getByRole('option', { name: 'Island' })).toBeInTheDocument());

    act(() => deliverMessage(buildGameEventMessage({
      gameId: 42, playerId: 1, ext: Event_DrawCards_ext,
      value: create(Event_DrawCardsSchema, { number: 1, cards: [create(ServerInfo_CardSchema, { id: 101, name: 'Island' })] }),
    })));
    const view = within(libraryView());
    expect(view.queryByRole('option', { name: 'Island' })).toBeNull();
    playFaceDown(view.getByRole('option', { name: 'Ponder' }));

    const moves = findAllGameCommands(Command_MoveCard_ext);
    expect(moves).toHaveLength(1);
    expect(moves[0].value).toMatchObject({
      startPlayerId: 1, startZone: 'deck', targetPlayerId: 1, targetZone: 'table',
      cardsToMove: { card: [{ cardId: 0, faceDown: true }] }, x: -1, y: 0,
    });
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
