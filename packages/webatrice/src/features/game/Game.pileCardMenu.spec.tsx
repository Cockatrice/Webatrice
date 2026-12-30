import './__test-utils__/mockGameNavigationAndDock';

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ZoneName } from '@cockatrice/sockatrice';
import { games } from '@cockatrice/datatrice';
import { makeCard } from '@cockatrice/datatrice/testing';

import { createMockWebClient } from '../../__test-utils__';
import { usePreference } from '../../hooks/useSettings';
import { lookupCard, lookupCards } from '../../services/cards/catalog/lookup';
import { PREFERENCE_DEFAULTS, type PreferenceKey } from '../../types';
import { renderGameView } from './__test-utils__/renderGameView';
import {
  buildSeatGameState, cardEl, chooseMenuPath, menuLabels, openContextMenu, openMenus, pileEl, type SeatGameSpec,
} from './__test-utils__/seatFixtures';
import Game from './Game';

vi.mock('../../hooks/useSettings');
vi.mock('../../services/cards/catalog/lookup', () => {
  const CARDS: Record<string, object> = {
    Bear: { typeLine: 'Creature — Bear', power: '2', toughness: '2', tableRow: 2 },
    Gate: { typeLine: 'Land — Gate', tableRow: 0, cipt: true },
    Shock: { typeLine: 'Instant', tableRow: 3 },
    Aura: { typeLine: 'Enchantment — Aura', tableRow: 1 },
  };
  const lookup = (name: string) => ({ found: true, source: 'scryfall', name, printings: [], ...CARDS[name] });
  return {
    lookupCard: vi.fn(async (name: string) => lookup(name)),
    lookupCards: vi.fn(async (inputs: Array<string | { name: string }>) =>
      new Map(inputs.map((i) => (typeof i === 'string' ? i : i.name)).map((name) => [name, lookup(name)]))),
    lookupCardsCached: vi.fn(async (names: string[]) => new Map(names.map((name) => [name, lookup(name)]))),
    fetchAllPrintings: vi.fn(async () => []),
  };
});

const BEAR = 40;
const GATE = 41;
const SHOCK = 42;
const AURA = 43;
const HOST = 10;
const pile = () => [
  makeCard({ id: BEAR, name: 'Bear' }), makeCard({ id: GATE, name: 'Gate' }), makeCard({ id: SHOCK, name: 'Shock' }),
  makeCard({ id: AURA, name: 'Aura' }),
];
const FULL = ['Play', 'Play Face Down', 'Clone', 'Move to', 'Attach to card...', 'Draw arrow...', 'Select All', 'Select Column'];
const SHORT = ['Draw arrow...', 'Clone', 'Select All', 'Select Column'];

type Pile = typeof ZoneName.GRAVE | typeof ZoneName.EXILE;
const VIEW: Record<Pile, ['Graveyard' | 'Exile', string]> = {
  [ZoneName.GRAVE]: ['Graveyard', 'View graveyard'],
  [ZoneName.EXILE]: ['Exile', 'View exile'],
};

async function openPile(zone: Pile, { owner = 1, spec }: { owner?: number; spec?: Partial<SeatGameSpec> } = {}) {
  const webClient = createMockWebClient();
  const { store } = await renderGameView(<Game />, {
    preloadedState: buildSeatGameState({
      localPlayerId: 1,
      seats: [1, 2].map((playerId) => ({
        playerId,
        table: playerId === 1 ? [makeCard({ id: HOST, name: 'Host', x: 0, y: 0 })] : [],
        deckCount: 40,
        ...(playerId === owner && (zone === ZoneName.GRAVE ? { grave: pile() } : { exile: pile() })),
      })),
      ...spec,
    }),
    webClient,
  });
  openContextMenu(pileEl(VIEW[zone][0], owner - 1));
  await act(async () => chooseMenuPath(VIEW[zone][1]));
  const card = (id: number) => [...document.querySelectorAll<HTMLElement>(`[role="option"][data-card-id="${id}"]`)].at(-1)!;
  const select = (...ids: number[]) => ids.forEach((id) => act(() => {
    fireEvent.keyDown(card(id), { key: ' ' });
  }));
  const choose = (id: number, ...path: string[]) => {
    openContextMenu(card(id));
    chooseMenuPath(...path);
  };
  return { game: webClient.request.game, card, select, choose, store };
}

type GameRequests = ReturnType<typeof createMockWebClient>['request']['game'];
const moves = (game: GameRequests) => vi.mocked(game.moveCard).mock.calls.map(([, params]) => params);
const move = (zone: Pile, cards: object[], targetZone: string, position: object, playerId = 1) => ({
  startPlayerId: playerId, startZone: zone, cardsToMove: { card: cards }, targetPlayerId: playerId, targetZone, ...position,
});

async function expectImmediateMoves(game: GameRequests, expected: ReturnType<typeof move>[]) {
  expect(moves(game)).toEqual(expected);
  // The optimistically moved cards load their images. Resolving those lookups must not send more moves.
  await act(async () => {});
  expect(moves(game)).toEqual(expected);
}

afterEach(() => {
  vi.mocked(usePreference).mockImplementation(((key: PreferenceKey) => PREFERENCE_DEFAULTS[key]) as typeof usePreference);
});

describe.each([ZoneName.GRAVE, ZoneName.EXILE] as const)('own %s cards (desktop createGraveyardOrExileMenu)', (zone) => {
  it('plays each selected card where its type goes, highest id first', async () => {
    const { game, select, choose } = await openPile(zone);
    select(BEAR, GATE, SHOCK);
    choose(BEAR, 'Play');
    await expectImmediateMoves(game, [
      move(zone, [{ cardId: SHOCK }], ZoneName.STACK, { x: -1, y: 0 }),
      move(zone, [{ cardId: GATE, tapped: true }], ZoneName.TABLE, { x: -1, y: 2 }),
      move(zone, [{ cardId: BEAR }], ZoneName.STACK, { x: -1, y: 0 }),
    ]);
  });

  it('plays only the clicked card when it is outside the selection', async () => {
    const { game, select, choose } = await openPile(zone);
    select(BEAR, GATE);
    choose(SHOCK, 'Play');
    await expectImmediateMoves(game, [move(zone, [{ cardId: SHOCK }], ZoneName.STACK, { x: -1, y: 0 })]);
  });

  it('plays permanents straight onto the battlefield without "Play all nonlands onto the stack"', async () => {
    vi.mocked(usePreference).mockImplementation(((key: PreferenceKey) =>
      key === 'playToStack' ? false : PREFERENCE_DEFAULTS[key]) as typeof usePreference);
    const { game, select, choose } = await openPile(zone);
    select(BEAR, SHOCK);
    choose(BEAR, 'Play');
    await expectImmediateMoves(game, [
      move(zone, [{ cardId: SHOCK }], ZoneName.STACK, { x: -1, y: 0 }),
      move(zone, [{ cardId: BEAR, pt: '2/2' }], ZoneName.TABLE, { x: -1, y: 0 }),
    ]);
  });

  it('plays face down without giving the card away', async () => {
    const { game, choose } = await openPile(zone);
    choose(BEAR, 'Play Face Down');
    await expectImmediateMoves(game, [move(zone, [{ cardId: BEAR, faceDown: true }], ZoneName.TABLE, { x: -1, y: 0 })]);
  });

  it.each([
    ['Hand', ZoneName.HAND],
    ['Graveyard', ZoneName.GRAVE],
    ['Exile', ZoneName.EXILE],
  ])('moves the selection to %s in one command', async (label, targetZone) => {
    const { game, select, choose } = await openPile(zone);
    select(BEAR, SHOCK);
    choose(SHOCK, 'Move to', label);
    expect(moves(game)).toEqual([
      move(zone, [{ cardId: BEAR }, { cardId: SHOCK }], targetZone, { x: 0, y: 0, isReversed: false }),
    ]);
  });

  it('moves each selected card to its own battlefield row, in the order shown, with its printed P/T or tapped', async () => {
    const { game, select, choose } = await openPile(zone);
    select(BEAR, GATE, SHOCK);
    choose(BEAR, 'Move to', 'Table');
    await expectImmediateMoves(game, [
      move(zone, [{ cardId: BEAR, pt: '2/2' }], ZoneName.TABLE, { x: -1, y: 0 }),
      move(zone, [{ cardId: SHOCK }], ZoneName.TABLE, { x: -1, y: 1 }),
      move(zone, [{ cardId: GATE, tapped: true }], ZoneName.TABLE, { x: -1, y: 2 }),
    ]);
  });

  it.each([
    ['Top of library in random order', false, { start: 0, end: 1 }],
    ['Bottom of library in random order', true, { start: -2, end: -1 }],
  ])('moves the selection to the %s', async (label, isReversed, range) => {
    const { game, select, choose } = await openPile(zone);
    select(BEAR, SHOCK);
    choose(BEAR, 'Move to', label);
    expect(vi.mocked(game.moveCardAndShuffle).mock.calls).toEqual([[
      1,
      move(zone, [{ cardId: BEAR }, { cardId: SHOCK }], ZoneName.DECK, { x: 0, y: 0, isReversed }),
      { zoneName: ZoneName.DECK, ...range },
    ]]);
  });

  it('asks how deep into the library to put the selection', async () => {
    const { game, select, choose } = await openPile(zone);
    select(BEAR, SHOCK);
    choose(BEAR, 'Move to', 'X cards from the top of library...');
    const prompt = screen.getAllByRole('dialog').at(-1)!;
    const input = within(prompt).getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '3' } });
    fireEvent.submit(input.closest('form')!);
    expect(moves(game)).toEqual([
      move(zone, [{ cardId: BEAR }, { cardId: SHOCK }], ZoneName.DECK, { x: 2, y: 0, isReversed: false }),
    ]);
  });

  it('attaches by moving each card to the battlefield first (desktop ArrowAttachItem::attachCards)', async () => {
    const { game, select, choose } = await openPile(zone);
    select(BEAR, AURA);
    choose(AURA, 'Attach to card...');
    expect(moves(game)).toEqual([]);
    act(() => cardEl(HOST, 'battlefield').focus());
    await act(async () => {
      fireEvent.keyDown(cardEl(HOST, 'battlefield'), { key: 'Enter' });
    });
    await waitFor(() => expect(game.attachCard).toHaveBeenCalledTimes(2));
    expect(moves(game)).toEqual([
      move(zone, [{ cardId: AURA }], ZoneName.TABLE, { x: -1, y: 1 }),
      move(zone, [{ cardId: BEAR, pt: '2/2' }], ZoneName.TABLE, { x: -1, y: 0 }),
    ]);
    expect(vi.mocked(game.attachCard).mock.calls.map(([, params]) => params)).toEqual([AURA, BEAR].map((cardId) => ({
      startZone: ZoneName.TABLE, cardId, targetPlayerId: 1, targetZone: ZoneName.TABLE, targetCardId: HOST,
    })));
    const order = (fn: unknown) => vi.mocked(fn as () => void).mock.invocationCallOrder;
    expect([order(game.moveCard)[0], order(game.attachCard)[0], order(game.moveCard)[1], order(game.attachCard)[1]])
      .toEqual([...order(game.moveCard), ...order(game.attachCard)].sort((a, b) => a - b));
  });

  it('gives other players the short menu', async () => {
    const opponent = await openPile(zone, { owner: 2 });
    expect(menuLabels(openContextMenu(opponent.card(BEAR)))).toEqual(SHORT);
  });
});

it('attaches a card from the stack the same way', async () => {
  const webClient = createMockWebClient();
  await renderGameView(<Game />, {
    preloadedState: buildSeatGameState({
      localPlayerId: 1,
      seats: [
        { playerId: 1, table: [makeCard({ id: HOST, name: 'Host', x: 0, y: 0 })], stack: [makeCard({ id: AURA, name: 'Aura' })] },
        { playerId: 2 },
      ],
    }),
    webClient,
  });
  openContextMenu(cardEl(AURA, 'stack'));
  chooseMenuPath('Attach to card...');
  act(() => cardEl(HOST, 'battlefield').focus());
  await act(async () => {
    fireEvent.keyDown(cardEl(HOST, 'battlefield'), { key: 'Enter' });
  });
  const { game } = webClient.request;
  await waitFor(() => expect(game.attachCard).toHaveBeenCalledTimes(1));
  expect(moves(game)).toEqual([
    { ...move(ZoneName.GRAVE, [{ cardId: AURA }], ZoneName.TABLE, { x: -1, y: 1 }), startZone: ZoneName.STACK },
  ]);
});

describe('who may move graveyard and exile cards', () => {
  it('offers the owner the full menu', async () => {
    const { card } = await openPile(ZoneName.GRAVE);
    expect(menuLabels(openContextMenu(card(BEAR)))).toEqual(FULL);
  });

  it('gives spectators the short menu', async () => {
    const { card } = await openPile(ZoneName.GRAVE, { spec: { spectator: true, localPlayerId: -1 } });
    expect(menuLabels(openContextMenu(card(BEAR)))).toEqual(SHORT);
  });

  it('lets a judge act as the owner', async () => {
    const { game, card, choose } = await openPile(ZoneName.GRAVE, { owner: 2, spec: { judge: true } });
    expect(menuLabels(openContextMenu(card(BEAR)))).toEqual(FULL);
    await act(async () => {
      fireEvent.keyDown(openMenus()[0], { key: 'Escape' });
    });
    choose(BEAR, 'Move to', 'Exile');
    expect(vi.mocked(game.moveCard).mock.calls).toEqual([[
      1, move(ZoneName.GRAVE, [{ cardId: BEAR }], ZoneName.EXILE, { x: 0, y: 0, isReversed: false }, 2), 2,
    ]]);
  });

  it.each([
    ['Top of library in random order', false, { start: 0, end: 1 }],
    ['Bottom of library in random order', true, { start: -2, end: -1 }],
  ])('moves a judge\'s cards before shuffling them into the owner\'s library: %s', async (label, isReversed, range) => {
    const { game, select, choose } = await openPile(ZoneName.GRAVE, { owner: 2, spec: { judge: true } });
    select(GATE, SHOCK);
    choose(GATE, 'Move to', label);
    expect(game.moveCardAndShuffle).not.toHaveBeenCalled();
    expect(vi.mocked(game.sendGameCommands).mock.calls).toEqual([[1, [
      expect.objectContaining({ judgeTargetId: 2, value: expect.objectContaining({
        startPlayerId: 2, targetPlayerId: 2, targetZone: ZoneName.DECK, x: 0, isReversed,
      }) }),
      expect.objectContaining({ judgeTargetId: 2, value: expect.objectContaining({ zoneName: ZoneName.DECK, ...range }) }),
    ]]]);
  });
});

describe('cards whose type has not arrived yet', () => {
  type Lookup = Awaited<ReturnType<typeof lookupCard>>;
  const openUnknownPile = async () => {
    const answers = new Map<string, PromiseWithResolvers<Lookup>>();
    vi.mocked(lookupCard).mockImplementation((name) => {
      const answer = answers.get(name) ?? Promise.withResolvers<Lookup>();
      answers.set(name, answer);
      return answer.promise;
    });
    vi.mocked(lookupCards).mockResolvedValue(new Map());
    const pile = await openPile(ZoneName.GRAVE);
    const answer = (name: string, card: object) =>
      act(async () => answers.get(name)!.resolve({ found: true, source: 'scryfall', name, printings: [], ...card } as Lookup));
    const fail = (name: string) => act(async () => answers.get(name)!.reject(new Error('offline')));
    return { ...pile, answer, fail };
  };
  const catalog = vi.mocked(lookupCard).getMockImplementation()!;
  const catalogs = vi.mocked(lookupCards).getMockImplementation()!;
  afterEach(() => {
    vi.mocked(lookupCard).mockImplementation(catalog);
    vi.mocked(lookupCards).mockImplementation(catalogs);
  });

  it('waits, then plays each card where its type goes', async () => {
    const { game, select, choose, answer } = await openUnknownPile();
    select(GATE, SHOCK);
    choose(GATE, 'Play');
    await answer('Shock', { typeLine: 'Instant', tableRow: 3 });
    expect(moves(game)).toEqual([]);
    await answer('Gate', { typeLine: 'Land — Gate', tableRow: 0, cipt: true });
    expect(moves(game)).toEqual([
      move(ZoneName.GRAVE, [{ cardId: SHOCK }], ZoneName.STACK, { x: -1, y: 0 }),
      move(ZoneName.GRAVE, [{ cardId: GATE, tapped: true }], ZoneName.TABLE, { x: -1, y: 2 }),
    ]);
  });

  it('waits before choosing battlefield rows, keeping the order shown', async () => {
    const { game, select, choose, answer } = await openUnknownPile();
    select(BEAR, GATE);
    choose(GATE, 'Move to', 'Table');
    await answer('Gate', { typeLine: 'Land — Gate', tableRow: 0 });
    expect(moves(game)).toEqual([]);
    await answer('Bear', { typeLine: 'Creature — Bear', tableRow: 2, power: '2', toughness: '2' });
    expect(moves(game)).toEqual([
      move(ZoneName.GRAVE, [{ cardId: BEAR, pt: '2/2' }], ZoneName.TABLE, { x: -1, y: 0 }),
      move(ZoneName.GRAVE, [{ cardId: GATE }], ZoneName.TABLE, { x: -1, y: 2 }),
    ]);
  });

  it('still plays a card nobody knows, and one whose lookup fails', async () => {
    const { game, select, choose, answer, fail } = await openUnknownPile();
    select(BEAR, AURA);
    choose(BEAR, 'Play');
    await answer('Bear', { found: false, source: 'unknown' });
    await fail('Aura');
    expect(moves(game)).toEqual([
      move(ZoneName.GRAVE, [{ cardId: AURA }], ZoneName.STACK, { x: -1, y: 0 }),
      move(ZoneName.GRAVE, [{ cardId: BEAR }], ZoneName.STACK, { x: -1, y: 0 }),
    ]);
  });

  it('plays face down at once, and leaves out a card that has since gone', async () => {
    const { game, select, choose, answer, store } = await openUnknownPile();
    choose(SHOCK, 'Play Face Down');
    expect(moves(game)).toHaveLength(1);
    select(GATE, AURA);
    choose(GATE, 'Play');
    act(() => {
      store.dispatch(games.Actions.cardMovedBetweenZones({
        gameId: 1, fromPlayerId: 1, fromZone: ZoneName.GRAVE, fromCardId: AURA, toPlayerId: 1, toZone: ZoneName.EXILE,
        card: makeCard({ id: AURA, name: 'Aura' }),
      }));
    });
    await answer('Aura', { typeLine: 'Enchantment — Aura', tableRow: 1 });
    await answer('Gate', { typeLine: 'Land — Gate', tableRow: 0 });
    expect(moves(game).slice(1)).toEqual([move(ZoneName.GRAVE, [{ cardId: GATE }], ZoneName.TABLE, { x: -1, y: 2 })]);
  });
});
