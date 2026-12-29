import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { create } from '@bufbuild/protobuf';
import { Link, Route, Routes } from 'react-router-dom';
import { games } from '@cockatrice/datatrice';
import { makeCard } from '@cockatrice/datatrice/testing';
import { Event_GameStateChangedSchema } from '@cockatrice/sockatrice/generated';

import { AlertDialog } from '@app/dialogs';
import { ShortcutProvider } from '@app/feature-widgets/shortcuts';
import { shortcuts } from '@app/store';
import { RouteEnum } from '@app/types';
import RouteFocus from '../../feature-wrappers/layout/RouteFocus';
import { createMockWebClient } from '../../__test-utils__';
import { renderGameView } from './__test-utils__/renderGameView';
import {
  battlefieldEl, buildSeatGameState, cardEl, chooseMenuPath, openContextMenu, openMenus, type SeatGameSpec,
} from './__test-utils__/seatFixtures';
import Game from './Game';

vi.mock('../../services/cards/catalog/lookup', async () =>
  (await import('./__test-utils__/unknownCardCatalog')).unknownCardCatalog());

const OGRE = makeCard({ id: 10, name: 'Ogre', x: 0, y: 0 });
const BEAR = makeCard({ id: 20, name: 'Bear', x: 0, y: 0 });
const SPEC: SeatGameSpec = {
  localPlayerId: 1,
  activePlayerId: 1,
  seats: [
    { playerId: 1, name: 'Alice', table: [OGRE], deckCount: 40 },
    { playerId: 2, name: 'Bob', table: [BEAR], deckCount: 40 },
  ],
};

async function renderRoutes(spec: Partial<SeatGameSpec> = {}, { route = '/game/1', second, outside }: {
  route?: string;
  second?: Partial<SeatGameSpec>;
  outside?: React.ReactNode;
} = {}) {
  const webClient = createMockWebClient();
  const state = buildSeatGameState({ ...SPEC, ...spec });
  if (second) {
    const game = buildSeatGameState({ ...SPEC, ...second }).games.games[1];
    state.games.games[2] = { ...game, info: { ...game.info, gameId: 2 } };
  }
  const { store } = await renderGameView(
    <StrictMode>
      <ShortcutProvider>
        <nav><Link to="/game/1">First table</Link><Link to="/game/2">Second table</Link></nav>
        <Routes>
          <Route path={RouteEnum.GAME} element={<Game />} />
          <Route path="*" element={<main tabIndex={-1}>Elsewhere</main>} />
        </Routes>
        <RouteFocus />
        {outside}
      </ShortcutProvider>
    </StrictMode>,
    { preloadedState: state, webClient, route },
  );
  const start = () => act(async () => {
    store.dispatch(games.Actions.gameStateChanged({
      gameId: 1, data: create(Event_GameStateChangedSchema, { gameStarted: true, activePlayerId: 1, activePhase: 0 }),
    }));
  });
  const sent = () => Object.entries(webClient.request.game)
    .flatMap(([name, fn]) => (vi.isMockFunction(fn) ? fn.mock.calls.map(() => name) : []));
  return { store, start, sent };
}

const leaveLobby = () => within(screen.getByTestId('game-lobby')).getAllByRole('button').at(-1)!;
const follow = (name: string) => act(async () => {
  fireEvent.click(screen.getByRole('link', { name }));
});
const chat = () => screen.getByRole('combobox', { name: /ChatLog\.inputLabel|Game chat message/ }) as HTMLInputElement;
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    fireEvent.keyDown(document.activeElement!, { key, code: key, ...init });
  });

describe('focus when the board appears', () => {
  it('moves from the lobby to the own battlefield when the game starts, sending nothing', async () => {
    const { start, sent } = await renderRoutes({ started: false });
    act(() => leaveLobby().focus());
    await start();
    expect(battlefieldEl(1)).toHaveFocus();
    expect(battlefieldEl(1)).toHaveAccessibleName('Alice\'s battlefield, 1 card');
    expect(sent()).toEqual([]);
    expect(cardEl(OGRE.id, 'battlefield')).toHaveAttribute('aria-selected', 'false');

    await press('Tab');
    expect(battlefieldEl(1)).toHaveFocus();
    expect(sent()).toEqual(['setActivePhase']);
  });

  it('moves into the cards with an arrow key without selecting any', async () => {
    await renderRoutes();
    await press('ArrowRight');
    expect(cardEl(OGRE.id, 'battlefield')).toHaveFocus();
    expect(cardEl(OGRE.id, 'battlefield')).toHaveAttribute('aria-selected', 'false');
  });

  it('lands there when a running game opens, on the own seat wherever it is in the list', async () => {
    await renderRoutes({ localPlayerId: 2 });
    expect(battlefieldEl(2)).toHaveFocus();
  });

  it.each([
    ['a spectator', { spectator: true, localPlayerId: -1 }],
    ['a judge without a seat', { judge: true, localPlayerId: 9 }],
  ])('lands %s on the seat drawn nearest them', async (_label, spec) => {
    const { sent } = await renderRoutes(spec);
    expect(battlefieldEl(1)).toHaveFocus();
    expect(sent()).toEqual([]);
  });

  it('leaves focus alone on resyncs, turn changes and rotation', async () => {
    const { store, start } = await renderRoutes();
    act(() => (document.activeElement as HTMLElement).blur());
    const { players, seatOrder } = store.getState().games.games[1];
    await act(async () => {
      store.dispatch(games.Actions.gamePlayersReplaced({ gameId: 1, players: { ...players }, order: seatOrder }));
      store.dispatch(games.Actions.activePlayerSet({ gameId: 1, activePlayerId: 2 }));
    });
    await start();
    expect(document.body).toHaveFocus();
  });

  it.each([
    ['a modal dialog', <div role="dialog" aria-modal="true" key="d"><input aria-label="Elsewhere" /></div>],
    ['a chat window', <div role="region" key="c"><input aria-label="Elsewhere" /></div>],
    ['a menu', <div role="menu" key="m"><button aria-label="Elsewhere" /></div>],
  ])('does not take focus from %s', async (_label, outside) => {
    const { start } = await renderRoutes({ started: false }, { outside });
    const held = screen.getByLabelText('Elsewhere');
    act(() => held.focus());
    await start();
    expect(held).toHaveFocus();
  });

  it('stays out of the way of a modal dialog that has lost focus', async () => {
    const { start } = await renderRoutes({ started: false }, { outside: <div role="dialog" aria-modal="true" /> });
    await start();
    expect(document.body).toHaveFocus();
    await press('F6');
    expect(document.body).toHaveFocus();
  });

  it('follows the player from one running game to another', async () => {
    await renderRoutes({}, { second: { localPlayerId: 2 } });
    const tabs = () => within(screen.getByRole('navigation', { name: /Open tabs|TopBar\.tabs\.label/ })).getAllByRole('link');
    const other = tabs().find((tab) => tab.getAttribute('href')?.endsWith('/game/2'))!;
    act(() => other.focus());
    await act(async () => {
      fireEvent.click(other);
    });
    expect(battlefieldEl(2)).toHaveFocus();
  });
});

describe('focus when what had it goes', () => {
  const CAROL = { playerId: 3, name: 'Carol', deckCount: 40 };
  const three = { seats: [...SPEC.seats, CAROL] };
  type Store = Awaited<ReturnType<typeof renderRoutes>>['store'];
  const concede = (store: Store, playerId: number) => act(async () => {
    const { players, seatOrder } = store.getState().games.games[1];
    const player = players[playerId];
    store.dispatch(games.Actions.gamePlayersReplaced({
      gameId: 1,
      players: { ...players, [playerId]: { ...player, properties: { ...player.properties, conceded: true } } },
      order: seatOrder,
    }));
  });
  const settle = () => act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

  it.each([
    ['their own, landing where a watcher would', 1, 2],
    ['another player\'s, landing on their own', 2, 1],
  ])('leaves a battlefield whose player concedes: %s', async (_label, conceding, landing) => {
    const { store, sent } = await renderRoutes(three);
    act(() => battlefieldEl(conceding).focus());
    await concede(store, conceding);
    await waitFor(() => expect(battlefieldEl(landing)).toHaveFocus());
    expect(sent()).toEqual([]);
  });

  it('stays in chat, and on nothing after a click on an empty part of the page', async () => {
    const { store } = await renderRoutes(three);
    act(() => battlefieldEl(2).focus());
    act(() => chat().focus());
    await concede(store, 2);
    await settle();
    expect(chat()).toHaveFocus();

    act(() => battlefieldEl(1).focus());
    await act(async () => battlefieldEl(1).blur());
    await concede(store, 1);
    await settle();
    expect(document.body).toHaveFocus();
  });

  it('goes to the lobby when the game ends', async () => {
    const { store } = await renderRoutes();
    await act(async () => {
      store.dispatch(games.Actions.gameStateChanged({
        gameId: 1, data: create(Event_GameStateChangedSchema, { gameStarted: false }),
      }));
    });
    expect(screen.getByTestId('game-lobby')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('comes to the battlefield when a dialog that was open as the game appeared closes', async () => {
    let close!: () => void;
    function Notice() {
      const [isOpen, setOpen] = useState(true);
      close = () => setOpen(false);
      return <AlertDialog isOpen={isOpen} title="Restart soon" message="" onDismiss={close} />;
    }
    const { start } = await renderRoutes({ started: false }, { outside: <Notice /> });
    await start();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /OK/ })).toHaveFocus();
    await act(async () => close());
    await waitFor(() => expect(battlefieldEl(1)).toHaveFocus());
  });

  it('waits for a dialog that is still returning focus to its opener', async () => {
    let open!: (next: boolean) => void;
    function Notice() {
      const [isOpen, setOpen] = useState(false);
      open = setOpen;
      return <AlertDialog isOpen={isOpen} title="Restart soon" message="" onDismiss={() => setOpen(false)} />;
    }
    await renderRoutes({}, { outside: <Notice /> });
    act(() => chat().focus());
    await act(async () => open(true));
    expect(chat()).not.toHaveFocus();
    // React can take a dialog out of the page some time before it runs the effect that returns focus.
    const layer = screen.getByRole('dialog').closest('[data-modal-layer]')!;
    layer.remove();
    await settle();
    expect(document.body).toHaveFocus();
    document.body.append(layer);
    await act(async () => open(false));
    await settle();
    expect(chat()).toHaveFocus();
  });
});

describe('F6 from the board', () => {
  it('reaches the controls either side of the battlefield, from it and from a lost focus', async () => {
    const { sent } = await renderRoutes();
    const own = battlefieldEl(1);
    for (const lose of [false, true]) {
      const from = () => act(() => (lose ? (document.activeElement as HTMLElement).blur() : own.focus()));
      from();
      await press('F6');
      const after = document.activeElement!;
      expect(own.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      from();
      await press('F6', { shiftKey: true });
      const before = document.activeElement!;
      expect(before).not.toBe(document.body);
      expect(own.compareDocumentPosition(before) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    }
    expect(sent()).toEqual([]);
  });

  it('leaves the battlefield even with a shortcut bound to F6, as a card does', async () => {
    const { store, sent } = await renderRoutes();
    act(() => {
      store.dispatch(shortcuts.Actions.setOverride({ actionId: 'game.nextPhase', sequences: ['F6'] }));
    });
    await press('F6');
    expect(sent()).toEqual([]);
    expect(battlefieldEl(1)).not.toHaveFocus();
  });

  it('leaves F6 in a card menu alone', async () => {
    await renderRoutes();
    openContextMenu(cardEl(OGRE.id, 'battlefield'));
    const item = document.activeElement;
    await press('F6');
    expect(openMenus()).toHaveLength(1);
    expect(document.activeElement).toBe(item);
  });
});

describe('chat across the start of a game', () => {
  const type = (value: string) => act(() => {
    fireEvent.change(chat(), { target: { value } });
  });

  it('keeps typing in game chat with the same words and caret', async () => {
    const { start, sent } = await renderRoutes({ started: false });
    act(() => chat().focus());
    type('good luck');
    chat().setSelectionRange(4, 7);
    await start();
    expect(screen.queryByTestId('game-lobby')).not.toBeInTheDocument();
    expect(chat()).toHaveFocus();
    expect(chat()).toHaveValue('good luck');
    expect([chat().selectionStart, chat().selectionEnd]).toEqual([4, 7]);
    expect(sent()).toEqual([]);
  });

  it('keeps an unsent message for a player who had moved on, and lands them on the board', async () => {
    const { start } = await renderRoutes({ started: false });
    type('good luck');
    act(() => leaveLobby().focus());
    await start();
    expect(chat()).toHaveValue('good luck');
    expect(battlefieldEl(1)).toHaveFocus();
  });

  it('keeps an unsent message with its own game', async () => {
    await renderRoutes({}, { second: {} });
    type('for the first table');
    await follow('Second table');
    expect(chat()).toHaveValue('');
    await follow('First table');
    expect(chat()).toHaveValue('for the first table');
    expect(battlefieldEl(1)).toHaveFocus();
  });

  it('does not take focus back later for typing that has already been handed over', async () => {
    const { start } = await renderRoutes({ started: false }, { second: {} });
    act(() => chat().focus());
    type('good luck');
    await start();
    expect(chat()).toHaveFocus();
    act(() => cardEl(OGRE.id, 'battlefield').focus());
    await follow('Second table');
    await follow('First table');
    expect(chat()).toHaveValue('good luck');
    expect(battlefieldEl(1)).toHaveFocus();
  });
});

describe('picking a target', () => {
  it('ends when another game is shown', async () => {
    const { sent } = await renderRoutes({}, { second: {} });
    const pickBear = async () => {
      act(() => cardEl(BEAR.id, 'battlefield').focus());
      await press('Enter');
    };
    openContextMenu(cardEl(OGRE.id, 'battlefield'));
    await act(async () => chooseMenuPath('Attach to card...'));
    await follow('Second table');
    await pickBear();
    await follow('First table');
    await pickBear();
    expect(sent()).not.toContain('attachCard');
  });
});
