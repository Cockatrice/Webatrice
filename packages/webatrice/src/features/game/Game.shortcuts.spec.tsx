
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { create } from '@bufbuild/protobuf';
import { games } from '@cockatrice/datatrice';
import { makeArrow, makeCard } from '@cockatrice/datatrice/testing';
import { ZoneName } from '@cockatrice/sockatrice';
import { CardAttribute, Command_IncCounter_ext, Event_AttachCardSchema } from '@cockatrice/sockatrice/generated';

import { ShortcutProvider, type ActionId } from '@app/feature-widgets/shortcuts';
import { usePreferences } from '@app/hooks';
import { PREFERENCE_DEFAULTS } from '@app/types';
import { shortcuts } from '@app/store';
import { createMockWebClient } from '../../__test-utils__';
import { renderGameView } from './__test-utils__/renderGameView';
import {
  buildSeatGameState,
  cardEl,
  chooseMenuPath,
  LIFE_COUNTER_ID,
  openContextMenu,
  type SeatGameSpec,
} from './__test-utils__/seatFixtures';
import { GameReadOnlyProvider } from './components/ui/GameReadOnlyContext';
import Game from './Game';

vi.mock('../../hooks/useSettings');

vi.mock('../../services/cards/catalog/lookup', () => {
  const unknown = (name: string) => ({ found: false, source: 'unknown', name, printings: [] });
  return {
    lookupCard: vi.fn(async (name: string) => unknown(name)),
    lookupCards: vi.fn(async (inputs: Array<string | { name: string }>) =>
      new Map(inputs.map((i) => {
        const name = typeof i === 'string' ? i : i.name;
        return [name, unknown(name)];
      }))),
    lookupCardsCached: vi.fn(async (names: string[]) => new Map(names.map((n) => [n, unknown(n)]))),
    fetchAllPrintings: vi.fn(async () => []),
  };
});

function seatState(spec: Partial<SeatGameSpec> = {}) {
  const state = buildSeatGameState({
    localPlayerId: 1,
    seats: [
      { playerId: 1, deckCount: 40, hand: [] },
      { playerId: 2, deckCount: 40 },
    ],
    ...spec,
  });
  const players = state.games!.games![1]!.players!;
  players[1]!.arrows = { 5: makeArrow({ id: 5 }), 6: makeArrow({ id: 6 }) };
  players[2]!.arrows = { 7: makeArrow({ id: 7 }) };
  return state;
}

async function renderGame(spec: Partial<SeatGameSpec> = {}, readOnly = false) {
  const webClient = createMockWebClient();
  const utils = await renderGameView(
    <ShortcutProvider>
      <GameReadOnlyProvider value={readOnly}><Game /></GameReadOnlyProvider>
    </ShortcutProvider>,
    { preloadedState: seatState(spec), webClient, route: '/game/1' },
  );
  return { ...utils, game: webClient.request.game };
}

function bindKey(store: Awaited<ReturnType<typeof renderGame>>['store'], actionId: ActionId, sequence: string) {
  act(() => {
    store.dispatch(shortcuts.Actions.setOverride({ actionId, sequences: [sequence] }));
  });
}

function press(code: string, init: KeyboardEventInit = {}, target: EventTarget = window) {
  const event = new KeyboardEvent('keydown', { code, cancelable: true, bubbles: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe('Game seat shortcuts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Ctrl+Shift+L on a remote battlefield', () => {
    const seats = [
      { playerId: 1, table: [makeCard({ id: 10, name: 'Ogre', pt: '3/3' })] },
      { playerId: 2, table: [makeCard({ id: 20, name: 'Bear', pt: '2/2' })] },
    ];
    const reduce = () => press('KeyL', { key: 'L', ctrlKey: true, shiftKey: true }, document.activeElement ?? window);
    async function select(id: number) {
      const card = cardEl(id, 'battlefield');
      await act(async () => card.focus());
      fireEvent.keyDown(card, { key: ' ', code: 'Space' });
      expect(card).toHaveAttribute('aria-selected', 'true');
    }

    it('reduces only the sender’s life once and returns to the local selection', async () => {
      const { game } = await renderGame({ seats });
      await select(20);
      expect(reduce().defaultPrevented).toBe(true);
      expect(game.incCounter).toHaveBeenCalledExactlyOnceWith(1, { counterId: LIFE_COUNTER_ID, delta: -2 }, expect.any(Object));
      expect(game.sendGameCommands).not.toHaveBeenCalled();
      expect(screen.getByRole('spinbutton', { name: /P1.*life/ })).toHaveAttribute('aria-valuenow', '18');
      expect(screen.getByRole('group', { name: /P2.*life/ })).toHaveTextContent('20');
      await select(10);
      reduce();
      expect(vi.mocked(game.incCounter).mock.calls.map(([, args]) => args.delta)).toEqual([-2, -3]);
    });

    it('resumes after selected cards split across two remote boards and reunite', async () => {
      const child = makeCard({
        id: 30, name: 'Wolf', pt: '3/3', attachPlayerId: 2, attachZone: ZoneName.TABLE, attachCardId: 20,
      });
      const { game, store } = await renderGame({ seats: [...seats, { playerId: 3, table: [child] }] });
      const setAttached = async (attached: boolean) => act(async () => {
        store.dispatch(games.Actions.cardAttached({
          gameId: 1, playerId: 3,
          data: create(Event_AttachCardSchema, {
            startZone: ZoneName.TABLE, cardId: 30,
            ...(attached ? { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 } : {}),
          }),
        }));
      });
      await select(20);
      await select(30);
      reduce();
      expect(game.incCounter).toHaveBeenCalledExactlyOnceWith(1, { counterId: LIFE_COUNTER_ID, delta: -5 }, expect.any(Object));

      await setAttached(false);
      reduce();
      expect(game.incCounter).toHaveBeenCalledTimes(1);

      await setAttached(true);
      reduce();
      expect(vi.mocked(game.incCounter).mock.calls.map(([, args]) => args.delta)).toEqual([-5, -5]);
    });

    it.each([
      { localPlayerId: 1, spectator: false },
      { localPlayerId: 9, spectator: true },
    ])('sends one judge command to the selected owner for judge $localPlayerId', async (judge) => {
      const { game } = await renderGame({ seats, ...judge, judge: true });
      await select(20);
      expect(reduce().defaultPrevented).toBe(true);
      expect(game.sendGameCommands).toHaveBeenCalledExactlyOnceWith(1, [{
        ext: Command_IncCounter_ext, value: expect.objectContaining({ counterId: LIFE_COUNTER_ID, delta: -2 }), judgeTargetId: 2,
      }]);
      expect(game.incCounter).not.toHaveBeenCalled();
    });

    it('leaves other seat shortcuts local and respects chat and modal guards', async () => {
      const { game } = await renderGame({ seats });
      await select(20);
      press('KeyR', { ctrlKey: true });
      expect(vi.mocked(game.deleteArrow).mock.calls.map(([, args]) => args.arrowId)).toEqual([5, 6]);
      const chat = screen.getByLabelText('ChatLog.inputLabel');
      fireEvent.keyDown(chat, { code: 'KeyL', ctrlKey: true, shiftKey: true });
      press('KeyL', { ctrlKey: true });
      expect(screen.getByRole('dialog', { name: 'Set life total' })).toBeInTheDocument();
      expect(press('KeyL', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(false);
      expect(game.incCounter).not.toHaveBeenCalled();
      expect(game.sendGameCommands).not.toHaveBeenCalled();
    });

    it.each([
      { mode: 'ordinary spectator', readOnly: false, spectator: true, localPlayerId: 9 },
      { mode: 'replay', readOnly: true, spectator: false, localPlayerId: 1 },
    ])('leaves the key alone for a $mode', async ({ readOnly, spectator, localPlayerId }) => {
      const { game } = await renderGame({ seats, spectator, localPlayerId }, readOnly);
      await select(20);
      expect(reduce().defaultPrevented).toBe(false);
      expect(game.incCounter).not.toHaveBeenCalled();
      expect(game.sendGameCommands).not.toHaveBeenCalled();
    });
  });

  it('Ctrl+R deletes each of the local player\'s arrows once and keeps the page from reloading', async () => {
    const { game } = await renderGame();

    const event = press('KeyR', { ctrlKey: true });

    expect(event.defaultPrevented).toBe(true);
    expect(vi.mocked(game.deleteArrow).mock.calls.map(([, params]) => params)).toEqual([
      { arrowId: 5 },
      { arrowId: 6 },
    ]);
  });

  it('Ctrl+L opens the set-life prompt and Ctrl+M the choose-mulligan prompt', async () => {
    await renderGame();

    press('KeyL', { ctrlKey: true });
    expect(screen.getByRole('dialog', { name: 'Set life total' })).toBeInTheDocument();
    act(() => {
      fireEvent.keyDown(screen.getByRole('dialog', { name: 'Set life total' }), { key: 'Escape' });
    });
    expect(screen.queryByRole('dialog', { name: 'Set life total' })).not.toBeInTheDocument();

    press('KeyM', { ctrlKey: true });
    expect(screen.getByRole('dialog', { name: 'Draw hand' })).toBeInTheDocument();
  });

  it('blocks the chat shortcut in the life prompt and restores it after Escape', async () => {
    const user = userEvent.setup();
    const { game, store } = await renderGame();
    expect(screen.getByRole('button', { name: 'NavRail.toggle.hide' })).toBeInTheDocument();
    const dock = screen.getByRole('complementary', { name: 'Game dock' });
    const chat = within(dock).getByLabelText('ChatLog.inputLabel');

    // The default Shift+Enter can submit the form. Use a key with no form action.
    bindKey(store, 'chat.focus', 'F8');
    await user.keyboard('{Control>}l{/Control}');
    const dialog = screen.getByRole('dialog', { name: 'Set life total' });
    const life = within(dialog).getByRole('textbox');
    expect(life).toHaveFocus();
    await user.keyboard('[F8]');
    expect(life).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(dialog).not.toBeInTheDocument();
    await user.keyboard('[F8]');
    expect(chat).toHaveFocus();
    for (const [name, command] of Object.entries(game)) {
      expect(command, name).not.toHaveBeenCalled();
    }
  });

  it('on macOS Cmd answers the Ctrl bindings, as Qt maps Ctrl to Cmd', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    const { game } = await renderGame();

    const event = press('KeyR', { metaKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(vi.mocked(game.deleteArrow).mock.calls.map(([, params]) => params)).toEqual([
      { arrowId: 5 },
      { arrowId: 6 },
    ]);

    press('KeyM', { metaKey: true });
    expect(screen.getByRole('dialog', { name: 'Draw hand' })).toBeInTheDocument();
  });

  it('off macOS Cmd+R is left to the browser', async () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
    const { game } = await renderGame();

    const event = press('KeyR', { metaKey: true });

    expect(event.defaultPrevented).toBe(false);
    expect(game.deleteArrow).not.toHaveBeenCalled();
  });

  it('a spectator has no seat to act on, so Ctrl+R stays with the browser', async () => {
    const { game } = await renderGame({ spectator: true, localPlayerId: 3 });

    const event = press('KeyR', { ctrlKey: true });

    expect(event.defaultPrevented).toBe(false);
    expect(game.deleteArrow).not.toHaveBeenCalled();
  });

  it('a bound "Reveal selected cards to all players" reveals the hand selection in one command', async () => {
    const { game, store } = await renderGame({
      seats: [
        { playerId: 1, deckCount: 40, hand: [makeCard({ id: 60, name: 'Opt' }), makeCard({ id: 61, name: 'Ponder' })] },
        { playerId: 2, deckCount: 40 },
      ],
    });
    act(() => {
      store.dispatch(shortcuts.Actions.setOverride({ actionId: 'game.revealSelectedToAll', sequences: ['Alt+KeyV'] }));
    });

    press('KeyV', { altKey: true });
    expect(game.revealCards).not.toHaveBeenCalled();

    openContextMenu(cardEl(60, 'hand'));
    chooseMenuPath('Select All');
    press('KeyV', { altKey: true });

    expect(game.revealCards).toHaveBeenCalledTimes(1);
    expect(game.revealCards).toHaveBeenCalledWith(1, { zoneName: 'hand', cardId: [60, 61] });
  });

  describe('the desktop shortcut groups', () => {
    const handSeats = {
      seats: [
        { playerId: 1, deckCount: 40, hand: [makeCard({ id: 60, name: 'Opt' }), makeCard({ id: 61, name: 'Ponder' })] },
        { playerId: 2, deckCount: 40 },
      ],
    };

    it('keeps the card selection and returns focus when Escape dismisses Roll Dice', async () => {
      const user = userEvent.setup();
      const { game } = await renderGame(handSeats);
      const first = cardEl(60, 'hand');
      const second = cardEl(61, 'hand');
      act(() => first.focus());
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
      expect(second).toHaveFocus();
      expect(first).toHaveAttribute('aria-selected', 'true');
      expect(second).toHaveAttribute('aria-selected', 'true');

      await user.keyboard('{Control>}i{/Control}');
      const dialog = screen.getByRole('dialog', { name: 'Roll Dice' });
      expect(within(dialog).getByLabelText('Number of sides')).toHaveFocus();
      await user.tab();
      expect(within(dialog).getByLabelText('Number of dice')).toHaveFocus();
      await user.tab();
      expect(within(dialog).getByRole('button', { name: /cancel/i })).toHaveFocus();
      await user.keyboard('{Control>}d{/Control}{Escape}');

      expect(dialog).not.toBeInTheDocument();
      expect(game.drawCards).not.toHaveBeenCalled();
      expect(game.setActivePhase).not.toHaveBeenCalled();
      expect(game.rollDie).not.toHaveBeenCalled();
      expect(second).toHaveFocus();
      expect(first).toHaveAttribute('aria-selected', 'true');
      expect(second).toHaveAttribute('aria-selected', 'true');

      await user.keyboard('{Escape}');
      expect(first).toHaveAttribute('aria-selected', 'false');
      expect(second).toHaveAttribute('aria-selected', 'false');
    });

    it('Move selected card: Ctrl+Delete moves the hand selection to the graveyard in one command', async () => {
      const { game } = await renderGame(handSeats);
      openContextMenu(cardEl(60, 'hand'));
      chooseMenuPath('Select All');

      const event = press('Delete', { ctrlKey: true });

      expect(event.defaultPrevented).toBe(true);
      expect(vi.mocked(game.moveCard).mock.calls).toEqual([[1, expect.objectContaining({
        startZone: 'hand',
        cardsToMove: { card: [{ cardId: 60 }, { cardId: 61 }] },
        targetZone: 'grave',
      })]]);
    });

    it('Move top card: Ctrl+Shift+E plays the top card face down once', async () => {
      const { game } = await renderGame();
      const event = press('KeyE', { ctrlKey: true, shiftKey: true });
      expect(event.defaultPrevented).toBe(true);
      expect(vi.mocked(game.moveCard).mock.calls).toEqual([[1, expect.objectContaining({
        startZone: 'deck',
        cardsToMove: { card: [{ cardId: 0, faceDown: true }] },
        targetZone: 'table',
      })]]);
    });

    it('Move bottom card: a bound "Draw bottom card" draws the bottom card once', async () => {
      const { game, store } = await renderGame();
      act(() => {
        store.dispatch(shortcuts.Actions.setOverride({ actionId: 'game.drawBottomCard', sequences: ['Alt+KeyB'] }));
      });
      press('KeyB', { altKey: true });
      expect(vi.mocked(game.moveCard).mock.calls).toEqual([[1, expect.objectContaining({
        startZone: 'deck',
        cardsToMove: { card: [{ cardId: 39 }] },
        targetZone: 'hand',
      })]]);
    });

    it('Gameplay: a bound "Shuffle top cards" asks how many, then shuffles that many once', async () => {
      const { game, store } = await renderGame();
      bindKey(store, 'game.shuffleTopCards', 'Alt+KeyJ');
      press('KeyJ', { altKey: true });
      const dialog = screen.getByRole('dialog', { name: 'Shuffle top cards of library' });
      fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '5' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Shuffle' }));
      expect(vi.mocked(game.shuffle).mock.calls).toEqual([[1, { zoneName: 'deck', start: 0, end: 4 }]]);
    });

    const tableSeats = {
      seats: [
        {
          playerId: 1,
          deckCount: 40,
          hand: [],
          table: [makeCard({ id: 70, name: 'Bear', pt: '2/2' }), makeCard({ id: 71, name: 'Wall', pt: '0/4', tapped: true })],
        },
        { playerId: 2, deckCount: 40 },
      ],
    };
    const selectBattlefield = () => {
      openContextMenu(cardEl(70, 'battlefield'));
      chooseMenuPath('Select All');
    };
    const cardAttrs = (game: Awaited<ReturnType<typeof renderGame>>['game'], attribute: CardAttribute) =>
      vi.mocked(game.setCardAttr).mock.calls.map(([, p]) => p).filter((p) => p.attribute === attribute)
        .map((p) => [p.cardId, p.attrValue]);

    it('Card counters: a bound "Add counter (D)" adds one cyan counter to each selected card in one command', async () => {
      const { game, store } = await renderGame(tableSeats);
      bindKey(store, 'game.addCounterD', 'Alt+KeyD');
      selectBattlefield();
      press('KeyD', { altKey: true });
      expect(vi.mocked(game.bulkSetCardCounterEntries).mock.calls.map(([, entries]) => entries)).toEqual([[
        { ownerPlayerId: 1, zone: 'table', cardId: 70, counterId: 3, counterValue: 1 },
        { ownerPlayerId: 1, zone: 'table', cardId: 71, counterId: 3, counterValue: 1 },
      ]]);
    });

    it('Power and toughness: a bound "Move toughness to power" sets each selected card\'s P/T once', async () => {
      const { game, store } = await renderGame(tableSeats);
      bindKey(store, 'game.flowP', 'Alt+KeyF');
      selectBattlefield();
      await act(async () => press('KeyF', { altKey: true }));
      expect(cardAttrs(game, CardAttribute.AttrPT)).toEqual([[70, '3/1'], [71, '1/3']]);
    });

    it('Playing area: a bound "Tap / Untap" flips each selected card once', async () => {
      const { game, store } = await renderGame(tableSeats);
      bindKey(store, 'game.tapCard', 'Alt+KeyT');
      selectBattlefield();
      await act(async () => press('KeyT', { altKey: true }));
      expect(cardAttrs(game, CardAttribute.AttrTapped)).toEqual([[70, '1'], [71, '0']]);
    });

    it('View: a bound "View exile" opens the exile view and sends nothing', async () => {
      const { game, store } = await renderGame();
      bindKey(store, 'game.viewExile', 'Alt+KeyX');
      press('KeyX', { altKey: true });
      expect(screen.getByRole('dialog', { name: 'Exile — P1' })).toBeInTheDocument();
      expect(game.moveCard).not.toHaveBeenCalled();
    });

    it('Player counters: Shift+F12 / Shift+F11 add and remove one life; F12 itself stays with the browser', async () => {
      const { game } = await renderGame();
      const devtools = press('F12');
      press('F12', { shiftKey: true });
      press('F11', { shiftKey: true });
      expect(devtools.defaultPrevented).toBe(false);
      expect(vi.mocked(game.incCounter).mock.calls.map(([, params]) => params)).toEqual([
        { counterId: LIFE_COUNTER_ID, delta: 1 },
        { counterId: LIFE_COUNTER_ID, delta: -1 },
      ]);
    });

    it('Game phases: a bound phase key sets that phase once', async () => {
      const { game, store } = await renderGame();
      act(() => {
        store.dispatch(shortcuts.Actions.setOverride({ actionId: 'game.setPhase3', sequences: ['Alt+KeyP'] }));
      });
      press('KeyP', { altKey: true });
      expect(vi.mocked(game.setActivePhase).mock.calls.map(([, params]) => params)).toEqual([{ phase: 3 }]);
    });

    it('Hand: a bound "Reveal hand to all players" reveals the whole hand once; a spectator reveals nothing', async () => {
      const bind = (store: Awaited<ReturnType<typeof renderGame>>['store']) => act(() => {
        store.dispatch(shortcuts.Actions.setOverride({ actionId: 'game.revealHandToAll', sequences: ['Alt+KeyV'] }));
      });
      const seated = await renderGame(handSeats);
      bind(seated.store);
      press('KeyV', { altKey: true });
      expect(vi.mocked(seated.game.revealCards).mock.calls).toEqual([[1, { zoneName: 'hand' }]]);
      seated.unmount();

      const spectator = await renderGame({ ...handSeats, localPlayerId: 3, spectator: true });
      bind(spectator.store);
      const event = press('KeyV', { altKey: true });
      expect(event.defaultPrevented).toBe(false);
      expect(spectator.game.revealCards).not.toHaveBeenCalled();
    });
  });

  const withMacros = (messageMacros: readonly string[]) =>
    vi.mocked(usePreferences).mockReturnValue({ ...PREFERENCE_DEFAULTS, messageMacros });
  afterEach(() => {
    vi.mocked(usePreferences).mockImplementation(() => PREFERENCE_DEFAULTS);
  });

  it('Alt+digit sends the matching message macro verbatim, and nothing without one', async () => {
    withMacros(['gg', 'Respond?']);
    const { game } = await renderGame();

    press('Digit2', { altKey: true });
    press('Digit3', { altKey: true });

    expect(vi.mocked(game.gameSay).mock.calls).toEqual([[1, { message: 'Respond?' }]]);
  });

  it('a spectator has no Say macros', async () => {
    withMacros(['gg']);
    const { game } = await renderGame({ localPlayerId: 3, spectator: true });
    press('Digit1', { altKey: true });
    expect(game.gameSay).not.toHaveBeenCalled();
  });

  it.each([2, 4])('%i seats install no keydown listener of their own', async (seatCount) => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const seats = Array.from({ length: seatCount }, (_, i) => ({ playerId: i + 1, deckCount: 40 }));
    const { unmount } = await renderGame({ seats });

    // One each for the shortcuts, clearing the selection, and F6 from the board (useBoardFocus).
    const keydownAdds = add.mock.calls.filter(([type]) => type === 'keydown');
    expect(keydownAdds).toHaveLength(3);

    unmount();
    for (const [, listener] of keydownAdds) {
      expect(remove.mock.calls.some(([type, l]) => type === 'keydown' && l === listener)).toBe(true);
    }
  });
});
