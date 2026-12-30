import { DndContext, useSensor, useSensors } from '@dnd-kit/core';
import { create } from '@bufbuild/protobuf';
import { games } from '@cockatrice/datatrice';
import { ZoneName } from '@cockatrice/sockatrice';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import {
  makeCard,
  makeGameEntry,
  makePlayerEntry,
  makePlayerProperties,
  makeZoneEntry,
} from '@cockatrice/datatrice/testing';
import type { ServerInfo_Card } from '@cockatrice/sockatrice/generated';
import { Event_MoveCardSchema, ServerInfo_Zone_ZoneType } from '@cockatrice/sockatrice/generated';

import { makeStoreState, makeUser } from '../../../../__test-utils__';
import { renderGameView } from '../../__test-utils__/renderGameView';
import { getSettings, settingsStore } from '../../../../hooks/useSettings';
import { lookupCardsCached } from '../../../../services/cards/catalog/lookup';
import { GamePointerSensor } from '../../hooks/gamePointerSensor';
import { ActiveSeatDragProvider } from '../../components/ui/SeatDragContext';
import { GameReadOnlyProvider } from '../../components/ui/GameReadOnlyContext';
import { usePendingTargetContext } from '../../components/ui/PendingTargetContext';
import { GameSelectionProvider } from '../../components/ui/GameSelectionContext';
import type { ZoneViewTarget } from '../../hooks/dialogs/gameDialogs.types';
import ZoneViewDialog from './ZoneViewDialog';

vi.mock('../../../../services/cards/catalog/lookup', () => ({
  lookupCardsCached: vi.fn(async (names: string[]) =>
    new Map(names.map((name) => [name, { found: false, source: 'unknown', name, printings: [] }]))),
}));

const OPT = makeCard({ id: 7, name: 'Opt' });
const DURESS = makeCard({ id: 8, name: 'Duress' });

type ZoneSpec = {
  name: NonNullable<Parameters<typeof makeZoneEntry>[0]['name']>;
  cards?: ServerInfo_Card[];
  cardCount: number;
  revealedCards?: ServerInfo_Card[];
};

function stateWith(zone: ZoneSpec) {
  const seat = (playerId: number, name: string) => {
    const entry = makeZoneEntry({
      name: zone.name, cards: zone.cards ?? [], cardCount: zone.cardCount,
      type: zone.name === ZoneName.DECK || zone.name === ZoneName.SIDEBOARD
        ? ServerInfo_Zone_ZoneType.HiddenZone : ServerInfo_Zone_ZoneType.PublicZone,
    });
    entry.revealedCards = zone.revealedCards;
    return makePlayerEntry({
      properties: makePlayerProperties({ playerId, userInfo: makeUser({ name }) }),
      zones: { [zone.name]: entry },
    });
  };
  return makeStoreState({
    games: {
      games: {
        1: makeGameEntry({ localPlayerId: 1, players: { 1: seat(1, 'Trajer'), 2: seat(2, 'Opp') } }),
      },
    },
  });
}

async function renderView(
  view: ZoneViewTarget,
  zone: Parameters<typeof stateWith>[0],
  options: Parameters<typeof renderGameView>[1] = {},
) {
  const handleClose = vi.fn();
  const result = await renderGameView(<ZoneViewDialog view={view} handleClose={handleClose} />, {
    preloadedState: stateWith(zone),
    ...options,
  });
  return { handleClose, ...result };
}

function panel(title: RegExp): HTMLElement {
  return screen.getByRole('heading', { name: title }).closest<HTMLElement>('.pointer-events-auto.resize')!;
}

const GRAVE = /^Graveyard/;

function viewCards(el: HTMLElement): HTMLElement[] {
  return Array.from(el.querySelectorAll<HTMLElement>('[data-card][data-card-id]'));
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  settingsStore.reset();
});

describe('ZoneViewDialog', () => {
  it('lists a public zone under its owner\'s name', async () => {
    await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT, DURESS], cardCount: 2 });

    const view = panel(/^Graveyard — Trajer/);
    expect(viewCards(view).map((el) => el.dataset.cardId).sort()).toEqual(['7', '8']);
    expect(within(view).queryByRole('checkbox', { name: 'ZoneViewPanel.shuffleOnClose' })).not.toBeInTheDocument();
  });

  it('lists the library\'s dump snapshot and passes its shuffle choice on close', async () => {
    const { handleClose } = await renderView(
      { playerId: 1, zoneName: ZoneName.DECK },
      { name: ZoneName.DECK, cardCount: 40, revealedCards: [makeCard({ id: 0, name: 'Island' })] },
    );
    const view = panel(/^Trajer's library/);
    expect(viewCards(view)).toHaveLength(1);
    const shuffle = within(view).getByRole('checkbox', { name: 'ZoneViewPanel.shuffleOnClose' });
    expect(shuffle).toBeChecked();

    fireEvent.click(within(view).getByTitle('ZoneViewPanel.close'));
    expect(handleClose).toHaveBeenLastCalledWith(true);

    fireEvent.click(shuffle);
    fireEvent.click(within(view).getByTitle('ZoneViewPanel.close'));
    expect(handleClose).toHaveBeenLastCalledWith(false);
  });

  it('focuses its search box when it opens, as desktop does by default', async () => {
    await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
    expect(within(panel(GRAVE)).getByRole('textbox')).toHaveFocus();
  });

  it('leaves the focus alone with "Auto focus search bar" off', async () => {
    const settings = await getSettings();
    settingsStore.setValue(Object.assign(settings, { focusCardViewSearchBar: false }));
    await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
    expect(within(panel(GRAVE)).getByRole('textbox')).not.toHaveFocus();
  });

  it('has no search box while "Keep game chat focused" is on, as desktop hides it', async () => {
    const settings = await getSettings();
    settingsStore.setValue(Object.assign(settings, { keepGameChatFocus: true }));
    await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
    expect(within(panel(GRAVE)).queryByRole('textbox')).not.toBeInTheDocument();
    expect(viewCards(panel(GRAVE))).toHaveLength(1);
  });

  describe('card view height, in desktop\'s rows', () => {
    const innerHeight = window.innerHeight;
    beforeEach(() => {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 2000 });
    });
    afterEach(() => {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: innerHeight });
    });

    const dialogHeight = () => panel(GRAVE).style.height;

    it('opens at "Maximum initial height for card view window"', async () => {
      await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      expect(dialogHeight()).toBe('1013px');
    });

    it('follows the setting, and keeps a size the user set instead', async () => {
      const settings = await getSettings();
      settingsStore.setValue(Object.assign(settings, { cardViewInitialRowsMax: 5 }));
      const first = await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      expect(dialogHeight()).toBe('408px');
      first.unmount();

      window.localStorage.setItem('webatrice.searchLibrarySize', JSON.stringify({ w: 900, h: 640 }));
      await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      expect(dialogHeight()).toBe('640px');
    });

    it('opens no taller than its cards need', async () => {
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function clientHeight() {
        return this.classList.contains('overflow-auto') ? 900 : 450;
      });
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function scrollHeight() {
        return this.classList.contains('overflow-auto') ? 900 : 450;
      });
      await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      expect(dialogHeight()).toBe('450px');
    });

    it('switches to the expanded height on a title bar double-click', async () => {
      await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      const content = panel(GRAVE).querySelector<HTMLElement>('.overflow-auto')!;
      content.getBoundingClientRect = () => new DOMRect(0, 0, 900, 1013);
      panel(GRAVE).getBoundingClientRect = () => new DOMRect(0, 0, 900, 1013);
      fireEvent.doubleClick(screen.getByRole('heading', { name: GRAVE }));
      expect(dialogHeight()).toBe('1416px');
    });

    it('expands and shrinks from a header button too, for the keyboard', async () => {
      await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      const content = panel(GRAVE).querySelector<HTMLElement>('.overflow-auto')!;
      content.getBoundingClientRect = () => new DOMRect(0, 0, 900, 1013);
      panel(GRAVE).getBoundingClientRect = () => new DOMRect(0, 0, 900, 1013);
      const expand = within(panel(GRAVE)).getByRole('button', { name: 'ZoneViewPanel.expand' });
      expect(expand).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(expand);
      expect(dialogHeight()).toBe('1416px');
      expect(expand).toHaveAttribute('aria-pressed', 'true');

      content.getBoundingClientRect = () => new DOMRect(0, 0, 900, 1416);
      panel(GRAVE).getBoundingClientRect = () => new DOMRect(0, 0, 900, 1416);
      fireEvent.doubleClick(expand);
      expect(dialogHeight()).toBe('1416px');
      fireEvent.click(expand);
      expect(dialogHeight()).toBe('1013px');
      expect(expand).toHaveAttribute('aria-pressed', 'false');
    });

    it('expands no taller than its cards need, as desktop caps the view at its contents', async () => {
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function scrollHeight() {
        return this.classList.contains('overflow-auto') ? 900 : 450;
      });
      await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      const content = panel(GRAVE).querySelector<HTMLElement>('.overflow-auto')!;
      content.getBoundingClientRect = () => new DOMRect(0, 0, 900, 900);
      panel(GRAVE).getBoundingClientRect = () => new DOMRect(0, 0, 900, 900);
      fireEvent.doubleClick(screen.getByRole('heading', { name: GRAVE }));
      expect(dialogHeight()).toBe('450px');
    });

    it('never shrinks on expand when the initial rows exceed the expanded rows', async () => {
      const settings = await getSettings();
      settingsStore.setValue(Object.assign(settings, { cardViewInitialRowsMax: 8, cardViewExpandedRowsMax: 5 }));
      await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
      expect(dialogHeight()).toBe('610px');
      const content = panel(GRAVE).querySelector<HTMLElement>('.overflow-auto')!;
      content.getBoundingClientRect = () => new DOMRect(0, 0, 900, 610);
      panel(GRAVE).getBoundingClientRect = () => new DOMRect(0, 0, 900, 610);
      fireEvent.doubleClick(screen.getByRole('heading', { name: GRAVE }));
      expect(dialogHeight()).toBe('610px');
    });
  });

  it('closes from its search box on Escape, which the game shortcut skips', async () => {
    const { handleClose } = await renderView(
      { playerId: 1, zoneName: ZoneName.GRAVE },
      { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 },
    );

    fireEvent.keyDown(within(panel(GRAVE)).getByRole('textbox'), { key: 'Escape' });

    expect(handleClose).toHaveBeenCalledWith(false);
  });

  it('lists a top / bottom N view in server order, labelled by deck position', async () => {
    const { handleClose } = await renderView(
      { playerId: 1, zoneName: ZoneName.DECK, numberCards: 3, isReversed: true },
      {
        name: ZoneName.DECK,
        cardCount: 10,
        revealedCards: [7, 8, 9].map((id) => makeCard({ id, name: `C${id}` })),
      },
    );
    const view = panel(/^Bottom 3 cards — Trajer/);

    expect(viewCards(view).map((el) => el.dataset.cardId)).toEqual(['7', '8', '9']);
    expect(viewCards(view).map((el) => el.parentElement!.lastElementChild!.textContent)).toEqual(['8', '9', 'Bottom']);

    fireEvent.click(within(view).getAllByRole('button', { name: 'Common.action.close' })[0]);
    expect(handleClose).toHaveBeenCalledWith(false);
  });

  it('counts the top card as 1, as the move dialogs do', async () => {
    await renderView(
      { playerId: 1, zoneName: ZoneName.DECK, numberCards: 3 },
      { name: ZoneName.DECK, cardCount: 10, revealedCards: [0, 1, 2].map((id) => makeCard({ id, name: `C${id}` })) },
    );

    const view = panel(/^Top 3 cards — Trajer/);
    expect(viewCards(view).map((el) => el.parentElement!.lastElementChild!.textContent)).toEqual(['Top', '2', '3']);
  });

  it('drags only the local player\'s own cards', async () => {
    await renderView({ playerId: 1, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });
    await renderView({ playerId: 2, zoneName: ZoneName.GRAVE }, { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 });

    expect(viewCards(panel(/^Graveyard — Trajer/))[0]).toHaveStyle({ cursor: 'grab' });
    expect(viewCards(panel(/^Graveyard — Opp/))[0].style.cursor).toBe('');
  });

  it('opens the owning seat\'s card menu for a graveyard or exile card', async () => {
    const openSeatCardMenu = vi.fn();
    await renderView(
      { playerId: 2, zoneName: ZoneName.GRAVE },
      { name: ZoneName.GRAVE, cards: [OPT], cardCount: 1 },
      { gameDialogs: { openSeatCardMenu } },
    );

    fireEvent.contextMenu(viewCards(panel(GRAVE))[0], { clientX: 5, clientY: 6 });

    expect(openSeatCardMenu).toHaveBeenCalledWith({
      kind: 'pile',
      playerId: 2,
      zone: ZoneName.GRAVE,
      cardId: '7',
      cardName: 'Opt',
      x: 5,
      y: 6,
      viewCardIds: ['7'],
      columnCardIds: ['7'],
    });
  });

  it('offers no card menu in a hand view', async () => {
    const openSeatCardMenu = vi.fn();
    await renderView(
      { playerId: 1, zoneName: ZoneName.HAND },
      { name: ZoneName.HAND, cards: [OPT], cardCount: 1 },
      { gameDialogs: { openSeatCardMenu } },
    );

    fireEvent.contextMenu(viewCards(panel(/^Hand/))[0]);

    expect(openSeatCardMenu).not.toHaveBeenCalled();
  });

  it('shows the game selection, and drops its own cards from it on close', async () => {
    let keys: ReadonlySet<string> = new Set(['1-grave-7', '1-table-3']);
    const setSelectedCardKeys = vi.fn((next: ReadonlySet<string> | ((prev: ReadonlySet<string>) => ReadonlySet<string>)) => {
      keys = typeof next === 'function' ? next(keys) : next;
    });
    const { unmount } = await renderGameView(
      <GameSelectionProvider selectedCardKeys={keys} setSelectedCardKeys={setSelectedCardKeys}>
        <ZoneViewDialog view={{ playerId: 1, zoneName: ZoneName.GRAVE }} handleClose={() => undefined} />
      </GameSelectionProvider>,
      { preloadedState: stateWith({ name: ZoneName.GRAVE, cards: [OPT, DURESS], cardCount: 2 }) },
    );
    const [first, second] = viewCards(panel(GRAVE)).sort((a, b) => a.dataset.cardId!.localeCompare(b.dataset.cardId!));

    expect(first.style.boxShadow).not.toBe('');
    expect(second.style.boxShadow).toBe('');

    act(() => unmount());
    expect([...keys]).toEqual(['1-table-3']);
  });
});

describe('playing from a zone view', () => {
  afterEach(() => games.clearOptimistic());

  function InteractiveView({ view }: { view: ZoneViewTarget }) {
    const sensors = useSensors(useSensor(GamePointerSensor, { activationDistance: 0 }));
    const { startAttach } = usePendingTargetContext();
    return (
      <DndContext sensors={sensors}>
        <button onClick={() => startAttach({ playerId: 1, zone: ZoneName.TABLE, cardId: 10, name: 'Aura' })}>Attach</button>
        <ActiveSeatDragProvider value={null}>
          <ZoneViewDialog view={view} handleClose={vi.fn()} />
        </ActiveSeatDragProvider>
      </DndContext>
    );
  }

  async function open(
    zone: ZoneSpec,
    { playerId = 1, judge = false, spectator = false, readOnly = false, canAct = true, ...view }: {
      playerId?: number; judge?: boolean; spectator?: boolean; readOnly?: boolean; canAct?: boolean;
      numberCards?: number; isReversed?: boolean;
    } = {},
  ) {
    const preloadedState = stateWith(zone);
    const game = preloadedState.games!.games[1];
    Object.assign(game, { judge, spectator, started: true });
    const zones = game.players[playerId].zones;
    zones[zone.name].revealedIsReversed = view.isReversed;
    zones[ZoneName.TABLE] = makeZoneEntry({ name: ZoneName.TABLE });
    zones[ZoneName.STACK] = makeZoneEntry({ name: ZoneName.STACK });
    const result = await renderGameView(
      <GameReadOnlyProvider value={readOnly}>
        <InteractiveView view={{ playerId, zoneName: zone.name, ...view }} />
      </GameReadOnlyProvider>,
      { preloadedState, cardVisualState: { canActFor: () => canAct } },
    );
    return { ...result, move: vi.mocked(result.webClient.request.game.moveCard) };
  }

  function click(el: HTMLElement, detail = 1, modifiers: MouseEventInit = {}) {
    fireEvent.pointerDown(el, { button: 0, ...modifiers });
    fireEvent.pointerUp(el, { button: 0, ...modifiers });
    fireEvent.click(el, { detail, ...modifiers });
    if (detail === 2) {
      fireEvent.doubleClick(el, { detail, ...modifiers });
    }
  }

  const option = (name: string) => screen.getByRole('option', { name });
  const grave = { name: ZoneName.GRAVE, cards: [OPT, DURESS], cardCount: 2 };
  const deck = { name: ZoneName.DECK, revealedCards: [OPT, DURESS], cardCount: 9 };

  it.each([
    { double: false, selected: false, modifier: 'ctrlKey', expected: [8] },
    { double: false, selected: true, modifier: 'metaKey', expected: [8, 7] },
    { double: true, selected: false, modifier: 'metaKey', expected: [8, 7] },
    { double: true, selected: true, modifier: 'ctrlKey', expected: [8] },
  ])('plays the clicked card or its group with $modifier (double=$double, selected=$selected)', async ({
    double, selected, modifier, expected,
  }) => {
    settingsStore.setValue(Object.assign(await getSettings(), { doubleClickToPlay: double, clickPlaysAllSelected: true }));
    const { move } = await open(grave);
    const duress = option('Duress');
    fireEvent.keyDown(option('Opt'), { key: ' ' });
    if (selected) {
      fireEvent.keyDown(duress, { key: ' ' });
    }
    const modifiers = { [modifier]: true };
    await act(async () => click(duress, 1, modifiers));
    expect(duress).toHaveAttribute('aria-selected', String(!selected));
    expect(move).toHaveBeenCalledTimes(double ? 0 : expected.length);
    await act(async () => click(duress, 2, modifiers));
    expect(move.mock.calls.map(([, params]) => params.cardsToMove?.card)).toEqual(expected.map((cardId) => [{ cardId }]));
  });

  it('plays the selected bottom cards face down in descending deck positions, once each', async () => {
    const { move } = await open(deck, { numberCards: 2, isReversed: true });
    const opt = option('Opt');
    click(opt);
    click(option('Duress'), 1, { ctrlKey: true });
    click(opt, 1, { shiftKey: true });
    expect(move).not.toHaveBeenCalled();
    click(opt, 2, { shiftKey: true });
    expect(move.mock.calls).toEqual([8, 7].map((cardId) => [1, {
      startPlayerId: 1, startZone: ZoneName.DECK, targetPlayerId: 1, targetZone: ZoneName.TABLE,
      cardsToMove: { card: [{ cardId, faceDown: true }] }, x: -1, y: 0,
    }]));
  });

  it('uses the clicked card alone when requested and sends printed values only for a face-up permanent', async () => {
    settingsStore.setValue(Object.assign(await getSettings(), { clickPlaysAllSelected: false, playToStack: false }));
    const bear = makeCard({ id: 0, name: 'Bear' });
    const { move } = await open({ name: ZoneName.SIDEBOARD, revealedCards: [bear, makeCard({ id: 1, name: 'Opt' })], cardCount: 2 });
    click(option('Opt'));
    click(option('Bear'), 1, { metaKey: true });
    vi.mocked(lookupCardsCached).mockResolvedValueOnce(new Map([['Bear', {
      name: 'Bear', found: true, source: 'dexie', printings: [], tableRow: 2, power: '2', toughness: '3', cipt: true,
    }]]));
    click(option('Bear'));
    await act(async () => click(option('Bear'), 2));
    expect(move.mock.calls).toEqual([[1, {
      startPlayerId: 1, startZone: ZoneName.SIDEBOARD, targetPlayerId: 1, targetZone: ZoneName.TABLE,
      cardsToMove: { card: [{ cardId: 0, pt: '2/3', tapped: true }] }, x: -1, y: 0,
    }]]);
  });

  it('plays by public card id independently of pending changes to the graveyard', async () => {
    const { move, webClient } = await open(grave);
    const pending = vi.mocked(webClient.protobuf.hasPendingZoneChange);
    pending.mockClear();
    click(option('Opt'));
    click(option('Opt'), 2, { shiftKey: true });
    expect(move).toHaveBeenCalledOnce();
    expect(pending).not.toHaveBeenCalled();
  });

  it('plays once on the first click in single-click mode, skipping Alt alone and filtered selections', async () => {
    settingsStore.setValue(Object.assign(await getSettings(), { doubleClickToPlay: false }));
    const { move } = await open(grave);
    const opt = option('Opt');
    click(opt, 1, { altKey: true });
    fireEvent.keyDown(opt, { key: ' ' });
    fireEvent.keyDown(option('Duress'), { key: ' ' });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Opt' } });
    expect(move).not.toHaveBeenCalled();
    await act(async () => click(opt));
    expect(move).toHaveBeenCalledTimes(1);
    expect(move.mock.calls[0][1]).toEqual({
      startPlayerId: 1, startZone: ZoneName.GRAVE, targetPlayerId: 1, targetZone: ZoneName.STACK,
      cardsToMove: { card: [{ cardId: 7 }] }, x: -1, y: 0,
    });
    await act(async () => click(opt, 2));
    expect(move).toHaveBeenCalledTimes(1);
  });

  it('leaves a pending target pick and keyboard or context-menu actions out of single-click play', async () => {
    settingsStore.setValue(Object.assign(await getSettings(), { doubleClickToPlay: false }));
    const { move } = await open(grave);
    const opt = option('Opt');
    fireEvent.keyDown(opt, { key: 'Enter' });
    fireEvent.contextMenu(opt, { button: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
    await act(async () => click(opt, 1, { shiftKey: true }));
    expect(move).not.toHaveBeenCalled();
  });

  it('ignores browser clicks after a drag or cancellation, and a double-click split across cards', async () => {
    const { move } = await open(grave);
    const opt = option('Opt');
    click(opt);
    click(option('Duress'), 2, { shiftKey: true });
    for (const cancel of [false, true]) {
      click(opt);
      fireEvent.pointerDown(opt, { button: 0, clientX: 10, clientY: 10 });
      if (cancel) {
        fireEvent.pointerCancel(opt);
      } else {
        fireEvent.pointerMove(opt, { clientX: 16, clientY: 10 });
        fireEvent.pointerUp(opt, { clientX: 10, clientY: 10 });
      }
      fireEvent.click(opt, { detail: 2, shiftKey: true });
      fireEvent.doubleClick(opt, { detail: 2, shiftKey: true });
    }
    expect(move).not.toHaveBeenCalled();
  });

  it.each([
    { playerId: 2, canAct: false },
    { playerId: 2, canAct: true },
    { spectator: true },
    { readOnly: true },
    { canAct: false },
  ])('sends nothing without control of a live seat %o', async (access) => {
    const { move } = await open(grave, access);
    click(option('Opt'));
    click(option('Opt'), 2, { shiftKey: true });
    expect(move).not.toHaveBeenCalled();
  });

  it('cancels a judge’s out-and-back press without starting a drag or playing', async () => {
    settingsStore.setValue(Object.assign(await getSettings(), { doubleClickToPlay: false }));
    const { move } = await open({ ...grave, name: ZoneName.EXILE }, { playerId: 2, judge: true });
    const opt = option('Opt');
    const press = { button: 0, clientX: 10, clientY: 10, shiftKey: true };
    fireEvent.pointerDown(opt, press);
    fireEvent.pointerMove(window, { ...press, clientX: 110 });
    fireEvent.pointerMove(window, press);
    fireEvent.pointerUp(opt, press);
    fireEvent.click(opt, { ...press, detail: 1 });
    expect(move).not.toHaveBeenCalled();
    click(opt, 1, { shiftKey: true });
    expect(move).toHaveBeenCalledTimes(1);
  });

  it('finishes a slow graveyard play after a different card moves immediately', async () => {
    settingsStore.setValue(Object.assign(await getSettings(), { doubleClickToPlay: false }));
    const { move } = await open(grave);
    const lookup = Promise.withResolvers<Awaited<ReturnType<typeof lookupCardsCached>>>();
    vi.mocked(lookupCardsCached).mockReturnValueOnce(lookup.promise);
    click(option('Opt'));
    click(option('Duress'), 1, { shiftKey: true });
    expect(screen.queryByRole('option', { name: 'Duress' })).toBeNull();
    await act(async () => lookup.resolve(new Map()));
    expect(move.mock.calls.map(([, params]) => [params.targetZone, params.cardsToMove?.card])).toEqual([
      [ZoneName.TABLE, [{ cardId: 8, faceDown: true }]],
      [ZoneName.STACK, [{ cardId: 7 }]],
    ]);
  });

  it.each([true, false])('cancels a delayed play if the card leaves, replaced = %s', async (replace) => {
    const { move, store } = await open(grave);
    const lookup = Promise.withResolvers<Awaited<ReturnType<typeof lookupCardsCached>>>();
    vi.mocked(lookupCardsCached).mockReturnValueOnce(lookup.promise);
    click(option('Opt'));
    click(option('Opt'), 2);
    const source = { gameId: 1, playerId: 1, zoneName: ZoneName.GRAVE };
    act(() => {
      store.dispatch(games.Actions.cardRemovedFromZone({ ...source, cardId: 7 }));
      if (replace) {
        store.dispatch(games.Actions.cardInsertedIntoZone({ ...source, card: makeCard({ id: 7, name: 'Opt' }) }));
      }
    });
    await act(async () => lookup.resolve(new Map()));
    expect(move).not.toHaveBeenCalled();
  });

  it('plays the surviving bottom card at its new position after the first move arrives', async () => {
    settingsStore.setValue(Object.assign(await getSettings(), { doubleClickToPlay: false }));
    const { move, store } = await open(deck, { numberCards: 2, isReversed: true });
    click(option('Opt'), 1, { shiftKey: true });
    act(() => {
      store.dispatch(games.Actions.cardMoved({
        gameId: 1, playerId: 1,
        data: create(Event_MoveCardSchema, {
          startPlayerId: 1, startZone: ZoneName.DECK, position: 7, cardId: 101, cardName: 'Opt',
          targetPlayerId: 1, targetZone: ZoneName.TABLE, newCardId: 201, faceDown: true, x: 0,
        }),
      }));
    });
    expect(screen.queryByRole('option', { name: 'Opt' })).toBeNull();
    click(option('Duress'), 1, { shiftKey: true });
    expect(move.mock.calls.map(([, params]) => params.cardsToMove?.card)).toEqual([
      [{ cardId: 7, faceDown: true }], [{ cardId: 7, faceDown: true }],
    ]);
  });

  it('rejects a stale bottom position even before the server updates the view', async () => {
    const { move } = await open({ ...deck, cardCount: 8 }, { isReversed: true });
    click(option('Opt'));
    click(option('Opt'), 2, { shiftKey: true });
    expect(move).not.toHaveBeenCalled();
  });

  it('wraps a judge’s play as the owner of the viewed exile', async () => {
    const { move } = await open({ ...grave, name: ZoneName.EXILE }, { playerId: 2, judge: true });
    click(option('Opt'));
    click(option('Opt'), 2, { altKey: true, shiftKey: true });
    expect(move.mock.calls).toEqual([[1, {
      startPlayerId: 2, startZone: ZoneName.EXILE, targetPlayerId: 2, targetZone: ZoneName.TABLE,
      cardsToMove: { card: [{ cardId: 7, faceDown: true }] }, x: -1, y: 0,
    }, 2]]);
  });

  it('does not resolve a position after the view closes', async () => {
    const { move, unmount } = await open(deck, { isReversed: true });
    const lookup = Promise.withResolvers<Awaited<ReturnType<typeof lookupCardsCached>>>();
    vi.mocked(lookupCardsCached).mockReturnValueOnce(lookup.promise);
    click(option('Opt'));
    click(option('Opt'), 2);
    unmount();
    await act(async () => lookup.resolve(new Map()));
    expect(move).not.toHaveBeenCalled();
  });

  it('discards a repeated or stale play even if the next card at that position has the same name', async () => {
    const { move, store } = await open({ ...deck, revealedCards: [makeCard({ id: 8, name: 'Opt' })] }, { isReversed: true });
    const lookup = Promise.withResolvers<Awaited<ReturnType<typeof lookupCardsCached>>>();
    vi.mocked(lookupCardsCached).mockReturnValueOnce(lookup.promise);
    const opt = option('Opt');
    click(opt);
    click(opt, 2);
    click(opt);
    click(opt, 2, { shiftKey: true });
    act(() => {
      store.dispatch(games.Actions.zoneViewRevealed({
        gameId: 1, playerId: 1, zoneName: ZoneName.DECK, cards: [makeCard({ name: 'Opt' })], isReversed: true,
      }));
    });
    expect(option('Opt')).toHaveAttribute('aria-selected', 'false');
    await act(async () => lookup.resolve(new Map()));
    expect(move).not.toHaveBeenCalled();
  });
});
