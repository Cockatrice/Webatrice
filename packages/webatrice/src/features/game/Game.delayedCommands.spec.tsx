import './__test-utils__/mockGameNavigationAndDock';

import { act, fireEvent, screen } from '@testing-library/react';
import { create } from '@bufbuild/protobuf';
import { Link, Route, Routes } from 'react-router-dom';
import { games } from '@cockatrice/datatrice';
import { makeCard } from '@cockatrice/datatrice/testing';
import { ZoneName } from '@cockatrice/sockatrice';
import { Event_GameStateChangedSchema } from '@cockatrice/sockatrice/generated';

import { createMockWebClient } from '../../__test-utils__';
import { lookupCard } from '../../services/cards/catalog/lookup';
import { RouteEnum } from '../../types';
import { renderGameView } from './__test-utils__/renderGameView';
import { buildSeatGameState, cardEl, chooseMenuPath, openContextMenu, pileEl } from './__test-utils__/seatFixtures';
import Game from './Game';

vi.mock('../../hooks/useSettings');
vi.mock('../../services/cards/catalog/lookup', async () =>
  (await import('./__test-utils__/unknownCardCatalog')).unknownCardCatalog());

type Lookup = Awaited<ReturnType<typeof lookupCard>>;
const HOST = 10;
const GATE = 41;
const BEAR = 42;
const LIBRARY = ['Bear', 'Gate', 'Shock', 'Gate'];

async function setup() {
  const answers = new Map<string, PromiseWithResolvers<Lookup>>();
  vi.mocked(lookupCard).mockImplementation((name) => {
    const answer = answers.get(name) ?? Promise.withResolvers<Lookup>();
    answers.set(name, answer);
    return answer.promise;
  });
  const webClient = createMockWebClient();
  const state = () => buildSeatGameState({
    localPlayerId: 1,
    seats: [{
      playerId: 1, table: [makeCard({ id: HOST, name: 'Host' })],
      grave: [makeCard({ id: GATE, name: 'Gate' }), makeCard({ id: BEAR, name: 'Bear' })],
    }, { playerId: 2 }],
  });
  const preloadedState = state();
  const other = state().games.games[1];
  preloadedState.games.games[2] = { ...other, info: { ...other.info, gameId: 2 } };
  const { store } = await renderGameView(
    <>
      <Link to="/game/1">First table</Link><Link to="/game/2">Second table</Link>
      <Routes><Route path={RouteEnum.GAME} element={<Game />} /></Routes>
    </>,
    { preloadedState, webClient, route: '/game/1' },
  );
  const { game } = webClient.request;
  const card = (id: number) => [...document.querySelectorAll<HTMLElement>(`[role="option"][data-card-id="${id}"]`)].at(-1)!;
  const openView = async (label: 'Library' | 'Graveyard', item: string) => {
    openContextMenu(pileEl(label));
    await act(async () => chooseMenuPath(item));
  };
  return {
    game,
    store,
    card,
    openGraveyard: () => openView('Graveyard', 'View graveyard'),
    openLibrary: async () => {
      await openView('Library', 'View library');
      await act(async () => {
        store.dispatch(games.Actions.zoneViewRevealed({
          gameId: 1, playerId: 1, zoneName: ZoneName.DECK, isReversed: false,
          cards: LIBRARY.map((name, id) => makeCard({ id, name })),
        }));
      });
    },
    select: (...ids: number[]) => ids.forEach((id) => act(() => {
      fireEvent.keyDown(card(id), { key: ' ' });
    })),
    choose: async (id: number, ...path: string[]) => {
      openContextMenu(card(id));
      chooseMenuPath(...path);
      await act(async () => {});
    },
    arrive: (name: string, info: object = { typeLine: 'Land', tableRow: 0 }) => act(async () =>
      answers.get(name)!.resolve({ found: true, source: 'scryfall', name, printings: [], ...info } as Lookup)),
    follow: (name: string) => act(async () => {
      fireEvent.click(screen.getByRole('link', { name }));
    }),
    setStarted: (gameStarted: boolean) => act(async () => {
      store.dispatch(games.Actions.gameStateChanged({
        gameId: 1, data: create(Event_GameStateChangedSchema, { gameStarted, activePlayerId: 1, activePhase: 0 }),
      }));
    }),
    moved: () => vi.mocked(game.moveCard).mock.calls.map(([gameId, { startZone, cardsToMove }]) =>
      [gameId, startZone, cardsToMove!.card!.map((c) => c.cardId)]),
  };
}

type Board = Awaited<ReturnType<typeof setup>>;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('library cards, whose id is their position', () => {
  it('are left alone when another card has taken that position during the wait', async () => {
    const { store, openLibrary, choose, arrive, moved } = await setup();
    await openLibrary();
    await choose(1, 'Play');
    act(() => {
      store.dispatch(games.Actions.zoneViewCardRemoved({ gameId: 1, playerId: 1, zoneName: ZoneName.DECK, position: 0 }));
    });
    await arrive('Gate');
    expect(moved()).toEqual([]);
  });

  it('are played once however often Play is chosen during the wait', async () => {
    const { openLibrary, choose, arrive, moved } = await setup();
    await openLibrary();
    await choose(1, 'Play');
    await choose(1, 'Play');
    await arrive('Gate');
    expect(moved()).toEqual([[1, ZoneName.DECK, [1]]]);
    await choose(3, 'Play');
    expect(moved()).toHaveLength(2);
  });

  it('are played once when Play is chosen again after their own details arrive but others are still awaited', async () => {
    const { openLibrary, select, choose, arrive, moved } = await setup();
    await openLibrary();
    select(0, 1);
    await choose(1, 'Play');
    await arrive('Gate');
    select(0);
    await choose(1, 'Play');
    await arrive('Bear');
    expect(moved()).toEqual([[1, ZoneName.DECK, [1]], [1, ZoneName.DECK, [0]]]);
  });

  it('can be played again when the first try waited too long', async () => {
    const { openLibrary, choose, arrive, moved } = await setup();
    await openLibrary();
    await choose(1, 'Play');
    const now = performance.now();
    vi.spyOn(performance, 'now').mockReturnValue(now + 60_000);
    await choose(1, 'Play');
    await arrive('Gate');
    expect(moved()).toEqual([[1, ZoneName.DECK, [1]]]);
  });

  it('go to the battlefield from the bottom up, so none shifts the next', async () => {
    const { openLibrary, select, choose, arrive, moved } = await setup();
    await openLibrary();
    select(0, 1, 3);
    await choose(1, 'Move to', 'Table');
    await arrive('Gate');
    await arrive('Bear');
    expect(moved()).toEqual([3, 1, 0].map((position) => [1, ZoneName.DECK, [position]]));
  });
});

describe('a command still waiting for card details', () => {
  const commands: Record<string, (board: Board) => Promise<void>> = {
    'Play': ({ choose }) => choose(GATE, 'Play'),
    'Move to Table': ({ choose }) => choose(GATE, 'Move to', 'Table'),
    'Attach': async ({ choose }) => {
      await choose(GATE, 'Attach to card...');
      act(() => cardEl(HOST, 'battlefield').focus());
      await act(async () => {
        fireEvent.keyDown(cardEl(HOST, 'battlefield'), { key: 'Enter' });
      });
    },
  };
  const interruptions: Record<string, (board: Board) => Promise<void>> = {
    'another game is shown': ({ follow }) => follow('Second table'),
    'the player goes to another game and back': async ({ follow }) => {
      await follow('Second table');
      await follow('First table');
    },
    'a new round starts': async ({ setStarted }) => {
      await setStarted(false);
      await setStarted(true);
    },
    'it takes too long': async () => {
      const now = performance.now();
      vi.spyOn(performance, 'now').mockReturnValue(now + 60_000);
    },
  };

  it.each(Object.keys(commands))('sends %s once they arrive', async (name) => {
    const board = await setup();
    await board.openGraveyard();
    await commands[name](board);
    expect(board.moved()).toEqual([]);
    await board.arrive('Gate');
    await vi.waitFor(() => expect(board.moved()).toEqual([[1, ZoneName.GRAVE, [GATE]]]));
  });

  it.each(Object.keys(commands).flatMap((name) => Object.keys(interruptions).map((when) => [name, when])))(
    'drops %s when %s', async (name, when) => {
      const board = await setup();
      await board.openGraveyard();
      await commands[name](board);
      await interruptions[when](board);
      await board.arrive('Gate');
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(board.moved()).toEqual([]);
      expect(board.game.attachCard).not.toHaveBeenCalled();
    });
});

it('closes card views and clears the selection when another game is shown', async () => {
  const { openGraveyard, select, choose, follow, moved } = await setup();
  await openGraveyard();
  select(GATE, BEAR);
  await follow('Second table');
  expect(screen.queryByText(/^Graveyard — /)).not.toBeInTheDocument();
  await openGraveyard();
  await choose(GATE, 'Move to', 'Exile');
  expect(moved()).toEqual([[2, ZoneName.GRAVE, [GATE]]]);
});
