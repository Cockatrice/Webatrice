import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';

import { games } from '@cockatrice/datatrice';
import {
  Command_DumpZone_ext,
  Command_MoveCard_ext,
  Command_Shuffle_ext,
  Event_DrawCards_ext,
  Event_DrawCardsSchema,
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

async function renderBoard() {
  connectRaw();
  renderFeatureScreen(<Game />);
  act(() => {
    store.dispatch(games.Actions.gameJoined({ data: buildEventGameJoined({ gameId: 42, localPlayerId: 1, hostId: 1 }) }));
    store.dispatch(games.Actions.gameStateChanged({ gameId: 42, data: buildEventGameStateChanged([1, 2], 1) }));
  });
  return waitFor(() => {
    const library = screen.getByRole('button', {
      name: testI18n.t('ZoneStack.pile', { zone: testI18n.t('ZoneStack.library'), count: 40 }),
    });
    expect(library).toHaveAttribute('data-pile-count', '40');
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

function answerDump(names: string[]) {
  const { cmdId } = findLastGameCommand(Command_DumpZone_ext);
  act(() => deliverMessage(buildResponseMessage(buildResponse({
    cmdId,
    ext: Response_DumpZone_ext,
    value: create(Response_DumpZoneSchema, {
      zoneInfo: create(ServerInfo_ZoneSchema, {
        name: 'deck',
        type: 2,
        cardCount: names.length,
        cardList: names.map((name, id) => create(ServerInfo_CardSchema, { id, name })),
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
    const ponder = view.getByRole('option', { name: 'Ponder' });
    for (const detail of [1, 2]) {
      fireEvent.pointerDown(ponder, { button: 0, shiftKey: true });
      fireEvent.pointerUp(ponder, { button: 0, shiftKey: true });
      fireEvent.click(ponder, { detail, shiftKey: true });
    }
    fireEvent.doubleClick(ponder, { detail: 2, shiftKey: true });

    const moves = findAllGameCommands(Command_MoveCard_ext);
    expect(moves).toHaveLength(1);
    expect(moves[0].value).toMatchObject({
      startPlayerId: 1, startZone: 'deck', targetPlayerId: 1, targetZone: 'table',
      cardsToMove: { card: [{ cardId: 0, faceDown: true }] }, x: -1, y: 0,
    });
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
