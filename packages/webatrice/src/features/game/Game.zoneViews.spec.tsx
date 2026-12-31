
import { act, fireEvent, screen, within } from '@testing-library/react';
import { ZoneName } from '@cockatrice/sockatrice';
import { games } from '@cockatrice/datatrice';
import { makeCard, makeZoneEntry } from '@cockatrice/datatrice/testing';
import { ServerInfo_Zone_ZoneType } from '@cockatrice/sockatrice/generated';

import { ShortcutProvider } from '@app/feature-widgets/shortcuts';

import { createMockWebClient } from '../../__test-utils__';
import { renderGameView } from './__test-utils__/renderGameView';
import {
  battlefieldEl,
  buildSeatGameState,
  chooseMenuPath,
  layoutBoxes,
  openContextMenu,
  pileEl,
  pointerDrag,
} from './__test-utils__/seatFixtures';
import Game from './Game';
import { lookupCard, lookupCardsCached } from '../../services/cards/catalog/lookup';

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

const DURESS = makeCard({ id: 40, name: 'Duress' });
const OPT = makeCard({ id: 41, name: 'Opt' });
const PATH = makeCard({ id: 50, name: 'Path' });
const SHOCK = makeCard({ id: 30, name: 'Shock' });
const THEIR_GRAVE = makeCard({ id: 60, name: 'Thoughtseize' });

async function renderSeats(mutate?: (state: ReturnType<typeof buildSeatGameState>) => void) {
  const webClient = createMockWebClient();
  const preloadedState = buildSeatGameState({
    localPlayerId: 1,
    seats: [
      { playerId: 1, hand: [SHOCK], grave: [DURESS, OPT], exile: [PATH], deckCount: 10, sideboardCount: 2 },
      { playerId: 2, handCount: 5, grave: [THEIR_GRAVE], deckCount: 33 },
    ],
  });
  mutate?.(preloadedState);
  const { store } = await renderGameView(<ShortcutProvider><Game /></ShortcutProvider>, {
    preloadedState,
    webClient,
    route: '/game/1',
  });
  return { game: webClient.request.game, store };
}

type Store = Awaited<ReturnType<typeof renderSeats>>['store'];

async function dumpArrives(store: Store, zoneName: string, names: string[], isReversed = false) {
  await act(async () => {
    store.dispatch(games.Actions.zoneViewRevealed({
      gameId: 1,
      playerId: 1,
      zoneName,
      cards: names.map((name, i) => makeCard({ id: i, name })),
      isReversed,
    }));
  });
}

function revealedIn(store: Store, zoneName: string) {
  return store.getState().games.games[1].players[1].zones[zoneName].revealedCards;
}

function titled(title: string): RegExp {
  return new RegExp(`^${title}`);
}

function zoneView(title: string): HTMLElement {
  return screen.getByRole('heading', { name: titled(title) }).closest<HTMLElement>('.pointer-events-auto.resize')!;
}

async function closeView(view: HTMLElement) {
  await act(async () => {
    fireEvent.click(within(view).getAllByRole('button', { name: /^(Common\.action\.close|ZoneViewPanel\.close)$/ })[0]);
  });
}

async function answerCountPrompt(title: RegExp, value: string) {
  const dialog = screen.getByRole('dialog', { name: title });
  fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value } });
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: 'View' }));
  });
}

const unknownCard = (name: string) => ({ found: false, source: 'unknown', name, printings: [] });

afterEach(() => {
  window.localStorage.clear();
  vi.mocked(lookupCard).mockImplementation(async (name) => unknownCard(name) as Awaited<ReturnType<typeof lookupCard>>);
  vi.mocked(lookupCardsCached).mockImplementation(async (names: string[]) =>
    new Map(names.map((n) => [n, unknownCard(n)])) as Awaited<ReturnType<typeof lookupCardsCached>>);
});

describe('seat zone views', () => {
  it('moves a custom-zone card through the keyboard move plan', async () => {
    const { game } = await renderSeats((state) => {
      state.games!.games![1]!.players[1].zones.command = makeZoneEntry({ name: 'command', cards: [OPT], cardCount: 1 });
    });
    openContextMenu(battlefieldEl(1));
    chooseMenuPath('Custom Zones', 'View custom zone \'command\'');
    const card = viewCard(zoneView('command'), OPT.id);
    act(() => card.focus());
    fireEvent.keyDown(card, { key: 'm', code: 'KeyM' });
    const dialog = screen.getByRole('dialog', { name: 'Move Opt' });
    fireEvent.change(within(dialog).getByLabelText('To'), { target: { value: 'hand' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(vi.mocked(game.moveCard).mock.calls[0]?.[1]).toMatchObject({
      startZone: 'command', targetZone: ZoneName.HAND, cardsToMove: { card: [{ cardId: OPT.id }] },
    });
    await act(async () => {});
  });

  it('plays a custom-zone instant using its card metadata', async () => {
    vi.mocked(lookupCard).mockImplementation(async (name) => ({
      ...unknownCard(name), ...(name === 'Custom instant' && { found: true, source: 'scryfall', typeLine: 'Instant' }),
    }) as Awaited<ReturnType<typeof lookupCard>>);
    const { game } = await renderSeats((state) => {
      state.games!.games![1]!.players[1].zones.command = makeZoneEntry({
        name: 'command', type: ServerInfo_Zone_ZoneType.PublicZone, cardCount: 1,
        cards: [makeCard({ id: 80, name: 'Custom instant' })],
      });
    });
    expect(lookupCard).toHaveBeenCalledWith('Custom instant');
    openContextMenu(battlefieldEl(1));
    chooseMenuPath('Custom Zones', 'View custom zone \'command\'');
    openContextMenu(viewCard(zoneView('command'), 80));
    chooseMenuPath('Play');
    expect(vi.mocked(game.moveCard).mock.calls[0]?.[1]).toMatchObject({ startZone: 'command', targetZone: ZoneName.STACK });
    await act(async () => {});
  });

  it.each([ServerInfo_Zone_ZoneType.PublicZone, ServerInfo_Zone_ZoneType.HiddenZone])(
    'moves and reveals cards from a custom zone of type %s', async (type) => {
      const { game, store } = await renderSeats((state) => {
      state.games!.games![1]!.players[1].zones.command = makeZoneEntry({
        name: 'command', type, cardCount: 1,
        cards: type === ServerInfo_Zone_ZoneType.HiddenZone ? [] : [OPT],
      });
      });
      openContextMenu(battlefieldEl(1));
      chooseMenuPath('Custom Zones', 'View custom zone \'command\'');
      if (type === ServerInfo_Zone_ZoneType.HiddenZone) {
        expect(game.dumpZone).toHaveBeenCalledWith(1, { playerId: 1, zoneName: 'command', numberCards: -1, isReversed: false });
        await dumpArrives(store, 'command', ['Opt']);
      } else {
        expect(game.dumpZone).not.toHaveBeenCalled();
      }
      const view = zoneView('command');
      const id = type === ServerInfo_Zone_ZoneType.HiddenZone ? 0 : OPT.id;
      openContextMenu(viewCard(view, id));
      chooseMenuPath('Reveal to...', 'P2');
      expect(game.revealCards).toHaveBeenCalledWith(1, { zoneName: 'command', cardId: [id], playerId: 2 });
      openContextMenu(viewCard(view, id));
      chooseMenuPath('Move to', 'Hand');
      expect(vi.mocked(game.moveCard).mock.calls[0]?.slice(0, 2)).toEqual([1, expect.objectContaining({
        startPlayerId: 1, startZone: 'command', targetZone: ZoneName.HAND,
        cardsToMove: { card: [{ cardId: id }] },
      })]);
      await closeView(view);
      expect(game.shuffle).not.toHaveBeenCalled();
      if (type === ServerInfo_Zone_ZoneType.HiddenZone) {
        expect(revealedIn(store, 'command')).toBeUndefined();
      }
      await act(async () => {});
    },
  );

  it('View library dumps the whole library and lists the snapshot', async () => {
    const { game, store } = await renderSeats();

    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');

    expect(game.dumpZone).toHaveBeenCalledTimes(1);
    expect(game.dumpZone).toHaveBeenCalledWith(1, {
      playerId: 1,
      zoneName: ZoneName.DECK,
      numberCards: -1,
      isReversed: false,
    });
    await dumpArrives(store, ZoneName.DECK, ['Island', 'Ponder']);
    const view = zoneView('P1\'s library');
    expect(view.querySelectorAll('[data-card][data-card-id]')).toHaveLength(2);
  });

  it('a library view card reveals to a player by its id', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');
    await dumpArrives(store, ZoneName.DECK, ['Island', 'Ponder']);

    const card = zoneView('P1\'s library').querySelector('[data-card][data-card-id="1"]')!;
    openContextMenu(card);
    chooseMenuPath('Reveal to...', 'P2');

    expect(game.revealCards).toHaveBeenCalledTimes(1);
    expect(game.revealCards).toHaveBeenCalledWith(1, { zoneName: ZoneName.DECK, cardId: [1], playerId: 2 });
  });

  it('closing the library view shuffles (on by default) and clears the snapshot', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');
    await dumpArrives(store, ZoneName.DECK, ['Island']);

    await closeView(zoneView('P1\'s library'));

    expect(game.shuffle).toHaveBeenCalledTimes(1);
    expect(game.shuffle).toHaveBeenCalledWith(1, { zoneName: ZoneName.DECK, start: 0, end: -1 });
    expect(revealedIn(store, ZoneName.DECK)).toBeUndefined();
    expect(screen.queryByRole('heading', { name: /^P1's library/ })).not.toBeInTheDocument();
  });

  it('does not shuffle on close when "shuffle when closing" is unticked', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');
    await dumpArrives(store, ZoneName.DECK, ['Island']);
    const view = zoneView('P1\'s library');

    fireEvent.click(within(view).getByRole('checkbox', { name: 'ZoneViewPanel.shuffleOnClose' }));
    await closeView(view);

    expect(game.shuffle).not.toHaveBeenCalled();
    expect(revealedIn(store, ZoneName.DECK)).toBeUndefined();
  });

  it('Escape in the search box closes the library view with exactly one shuffle', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');
    await dumpArrives(store, ZoneName.DECK, ['Island']);

    await act(async () => {
      fireEvent.keyDown(within(zoneView('P1\'s library')).getByRole('textbox'), { key: 'Escape' });
    });

    expect(screen.queryByRole('heading', { name: titled('P1\'s library') })).not.toBeInTheDocument();
    expect(game.shuffle).toHaveBeenCalledTimes(1);
  });

  it('Escape closes the library view with exactly one shuffle', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');
    await dumpArrives(store, ZoneName.DECK, ['Island']);

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    });

    expect(screen.queryByRole('heading', { name: /^P1's library/ })).not.toBeInTheDocument();
    expect(game.shuffle).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['View top cards of library...', /^view top cards of library$/i, false, 'Top'],
    ['View bottom cards of library...', /^view bottom cards of library$/i, true, 'Bottom'],
  ] as const)('%s dumps N cards and lists them in server order', async (item, prompt, isReversed, label) => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath(item);
    await answerCountPrompt(prompt, '3');

    expect(game.dumpZone).toHaveBeenCalledWith(1, {
      playerId: 1,
      zoneName: ZoneName.DECK,
      numberCards: 3,
      isReversed,
    });
    await dumpArrives(store, ZoneName.DECK, ['A', 'B', 'C'], isReversed);
    const view = zoneView(`${label} 3 cards — P1`);
    expect(view.querySelectorAll('[data-card][data-card-id]')).toHaveLength(3);

    await closeView(view);
    expect(game.shuffle).not.toHaveBeenCalled();
    expect(revealedIn(store, ZoneName.DECK)).toBeUndefined();
  });

  it('Escape cancels a drag out of the top cards and keeps them open', async ({ onTestFinished }) => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View top cards of library...');
    await answerCountPrompt(/^view top cards of library$/i, '2');
    await dumpArrives(store, ZoneName.DECK, ['A', 'B']);
    const own = battlefieldEl(1);
    const boxes = layoutBoxes([
      [(el) => el === own || el === own.firstElementChild, { left: 0, top: 500, width: 800, height: 400 }],
    ]);
    onTestFinished(() => boxes.mockRestore());
    const heading = within(zoneView('Top 2 cards — P1')).getByRole('heading');
    expect(heading).toHaveFocus();
    const card = viewCard(zoneView('Top 2 cards — P1'), 0);

    act(() => {
      fireEvent.pointerDown(card, { button: 0, clientX: 1000, clientY: 100 });
    });
    act(() => {
      fireEvent.pointerMove(window, { clientX: 100, clientY: 600 });
    });
    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape', code: 'Escape' });
    });
    await act(async () => {
      fireEvent.pointerUp(window, { button: 0, clientX: 100, clientY: 600 });
    });
    expect(game.moveCard).not.toHaveBeenCalled();
    expect(heading).toBeInTheDocument();

    // The same drag does move the card when nothing cancels it.
    await pointerDrag(card, { x: 1000, y: 100 }, { x: 100, y: 600 });
    expect(game.moveCard).toHaveBeenCalledTimes(1);
  });

  it('View top cards over an open library view closes it with its shuffle first', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');
    await dumpArrives(store, ZoneName.DECK, ['Island', 'Ponder']);

    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View top cards of library...');
    await answerCountPrompt(/^view top cards of library$/i, '3');

    expect(game.shuffle).toHaveBeenCalledTimes(1);
    expect(game.shuffle).toHaveBeenCalledWith(1, { zoneName: ZoneName.DECK, start: 0, end: -1 });
    expect(vi.mocked(game.shuffle).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(game.dumpZone).mock.invocationCallOrder[1]);
    expect(screen.queryByRole('heading', { name: titled('P1\'s library') })).not.toBeInTheDocument();
    expect(revealedIn(store, ZoneName.DECK)).toBeUndefined();
    await dumpArrives(store, ZoneName.DECK, ['A', 'B', 'C']);
    expect(zoneView('Top 3 cards — P1')).toBeInTheDocument();
  });

  it('View top cards over a library view without "shuffle when closing" does not shuffle', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View library');
    await dumpArrives(store, ZoneName.DECK, ['Island']);
    fireEvent.click(within(zoneView('P1\'s library')).getByRole('checkbox', { name: 'ZoneViewPanel.shuffleOnClose' }));

    openContextMenu(pileEl('Library', 0));
    chooseMenuPath('View top cards of library...');
    await answerCountPrompt(/^view top cards of library$/i, '3');

    expect(game.shuffle).not.toHaveBeenCalled();
    expect(game.dumpZone).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['Graveyard', 'View graveyard', 'Graveyard — P1', 2],
    ['Exile', 'View exile', 'Exile — P1', 1],
    ['Hand', 'View hand', 'Hand — P1', 1],
  ] as const)('%s view lists the public zone and sends nothing', async (pile, item, title, count) => {
    const { game } = await renderSeats();
    openContextMenu(pileEl(pile, 0));
    chooseMenuPath(item);

    const view = zoneView(title);
    expect(view.querySelectorAll('[data-card][data-card-id]')).toHaveLength(count);
    expect(within(view).queryByRole('checkbox', { name: 'ZoneViewPanel.shuffleOnClose' })).not.toBeInTheDocument();

    await closeView(view);
    expect(screen.queryByRole('heading', { name: titled(title) })).not.toBeInTheDocument();
    expect(game.dumpZone).not.toHaveBeenCalled();
    expect(game.shuffle).not.toHaveBeenCalled();
  });

  it('opens an opponent\'s graveyard under their name', async () => {
    await renderSeats();
    openContextMenu(pileEl('Graveyard', 1));
    await act(async () => chooseMenuPath('View graveyard'));

    expect(zoneView('Graveyard — P2').querySelectorAll('[data-card][data-card-id]')).toHaveLength(1);
  });

  it('closes a player\'s views when that player leaves, and keeps the others', async () => {
    const { game, store } = await renderSeats((state) => {
      state.games!.pings = { 1: { 1: 0, 2: 0 } };
    });
    openContextMenu(pileEl('Graveyard', 1));
    await act(async () => chooseMenuPath('View graveyard'));
    openContextMenu(pileEl('Graveyard', 0));
    await act(async () => chooseMenuPath('View graveyard'));
    expect(zoneView('Graveyard — P2')).toBeInTheDocument();

    act(() => {
      store.dispatch(games.Actions.playerLeft({ gameId: 1, playerId: 2, reason: 1, timeReceived: 0 }));
    });

    expect(screen.queryByRole('heading', { name: /^Graveyard — (P2|Player 2)/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /^Graveyard — / })).toHaveLength(1);
    expect(zoneView('Graveyard — P1')).toBeInTheDocument();
    expect(game.shuffle).not.toHaveBeenCalled();
  });

  it('keeps the graveyard and exile views open side by side', async () => {
    await renderSeats();
    openContextMenu(pileEl('Graveyard', 0));
    await act(async () => chooseMenuPath('View graveyard'));
    openContextMenu(pileEl('Exile', 0));
    await act(async () => chooseMenuPath('View exile'));

    expect(zoneView('Graveyard — P1')).toBeInTheDocument();
    expect(zoneView('Exile — P1')).toBeInTheDocument();
  });

  it('Tab on a card in a zone view moves focus, while Tab on a board card advances the phase', async () => {
    const { game } = await renderSeats();
    openContextMenu(pileEl('Graveyard', 0));
    await act(async () => chooseMenuPath('View graveyard'));

    const view = screen.getByRole('dialog', { name: 'Graveyard — P1' });
    const viewCard = view.querySelector<HTMLElement>(`[data-card-id="${DURESS.id}"]`)!;
    const tab = fireEvent.keyDown(viewCard, { key: 'Tab', code: 'Tab' });
    expect(tab).toBe(true);
    expect(game.setActivePhase).not.toHaveBeenCalled();

    const handCard = document.querySelector<HTMLElement>(`[data-card-id="${SHOCK.id}"]`)!;
    act(() => {
      fireEvent.keyDown(handCard, { key: 'Tab', code: 'Tab' });
    });
    expect(game.setActivePhase).toHaveBeenCalledTimes(1);
  });

  it('the sideboard view dumps the sideboard and clears the snapshot on close', async () => {
    const { game, store } = await renderSeats();
    openContextMenu(battlefieldEl(1));
    chooseMenuPath('Sideboard', 'View sideboard');

    expect(game.dumpZone).toHaveBeenCalledWith(1, {
      playerId: 1,
      zoneName: ZoneName.SIDEBOARD,
      numberCards: -1,
      isReversed: false,
    });
    await dumpArrives(store, ZoneName.SIDEBOARD, ['Duress', 'Negate']);
    const view = zoneView('Sideboard — P1');
    expect(view.querySelectorAll('[data-card][data-card-id]')).toHaveLength(2);

    await closeView(view);
    expect(revealedIn(store, ZoneName.SIDEBOARD)).toBeUndefined();
    expect(game.shuffle).not.toHaveBeenCalled();
  });
});

function viewCard(view: HTMLElement, cardId: number): HTMLElement {
  return view.querySelector<HTMLElement>(`[data-card][data-card-id="${cardId}"]`)!;
}

function isHighlighted(el: HTMLElement): boolean {
  return el.style.boxShadow !== '';
}

describe('zone view card menu', () => {
  it('Clone sends one token copy of the right-clicked card', async () => {
    const { game } = await renderSeats();
    openContextMenu(pileEl('Graveyard', 0));
    await act(async () => chooseMenuPath('View graveyard'));

    openContextMenu(viewCard(zoneView('Graveyard — P1'), DURESS.id));
    chooseMenuPath('Clone');

    expect(game.createToken).toHaveBeenCalledTimes(1);
    expect(game.createToken).toHaveBeenCalledWith(1, {
      zone: ZoneName.TABLE,
      cardName: 'Duress',
      cardProviderId: DURESS.providerId,
      color: '',
      pt: '',
      annotation: '',
      destroyOnZoneChange: true,
      x: -1,
      y: 0,
    });
  });

  it('Select All selects every card the view shows; Clone then clones each', async () => {
    const { game } = await renderSeats();
    openContextMenu(pileEl('Graveyard', 0));
    await act(async () => chooseMenuPath('View graveyard'));
    const view = zoneView('Graveyard — P1');

    openContextMenu(viewCard(view, DURESS.id));
    chooseMenuPath('Select All');

    expect(isHighlighted(viewCard(view, DURESS.id))).toBe(true);
    expect(isHighlighted(viewCard(view, OPT.id))).toBe(true);

    openContextMenu(viewCard(view, OPT.id));
    chooseMenuPath('Clone');
    expect(vi.mocked(game.createToken).mock.calls.map(([, params]) => params.cardName).sort()).toEqual(['Duress', 'Opt']);
  });

  it('Select Column selects the clicked card\'s column only', async () => {
    vi.mocked(lookupCardsCached).mockImplementation(async (names: string[]) =>
      new Map(names.map((name) => [name, {
        found: true,
        source: 'scryfall',
        name,
        typeLine: name === 'Opt' ? 'Instant' : 'Sorcery',
        printings: [],
      }])) as Awaited<ReturnType<typeof lookupCardsCached>>);
    await renderSeats();
    openContextMenu(pileEl('Graveyard', 0));
    await act(async () => chooseMenuPath('View graveyard'));
    const view = zoneView('Graveyard — P1');
    await within(view).findByText(/^Sorcery/);

    openContextMenu(viewCard(view, DURESS.id));
    chooseMenuPath('Select Column');

    expect(isHighlighted(viewCard(view, DURESS.id))).toBe(true);
    expect(isHighlighted(viewCard(view, OPT.id))).toBe(false);
  });
});
