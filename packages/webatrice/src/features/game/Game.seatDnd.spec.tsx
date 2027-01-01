
import { act, fireEvent } from '@testing-library/react';
import { ZoneName } from '@cockatrice/sockatrice';
import { makeCard } from '@cockatrice/datatrice/testing';

import { createMockWebClient } from '../../__test-utils__';
import { renderGameView } from './__test-utils__/renderGameView';
import {
  battlefieldEl,
  buildSeatGameState,
  cardEl,
  chooseMenuPath,
  layoutBoxes,
  openContextMenu,
  pileEl,
} from './__test-utils__/seatFixtures';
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

const BOLT = makeCard({ id: 10, name: 'Bolt', x: 3, y: 1 });
const OGRE = makeCard({ id: 11, name: 'Ogre', x: 0, y: 0 });
const SHOCK = makeCard({ id: 30, name: 'Shock' });
const OPT = makeCard({ id: 31, name: 'Opt' });
const COUNTER = makeCard({ id: 50, name: 'Counterspell' });
const DURESS = makeCard({ id: 40, name: 'Duress' });

const BF_BOX = { left: 0, top: 0, width: 800, height: 400 };
const GRAVE_BOX = { left: 981, top: 200, width: 80, height: 110 };
const STACK_BOX = { left: 1100, top: 0, width: 100, height: 400 };
const HAND_BOX = { left: 0, top: 500, width: 800, height: 120 };

async function renderLaidOut() {
  const webClient = createMockWebClient();
  await renderGameView(<Game />, {
    preloadedState: buildSeatGameState({
      localPlayerId: 1,
      seats: [
        { playerId: 1, table: [BOLT, OGRE], hand: [SHOCK, OPT], grave: [DURESS], stack: [COUNTER], deckCount: 40 },
        { playerId: 2, handCount: 5, deckCount: 33 },
      ],
    }),
    webClient,
  });
  const ownBf = battlefieldEl(1);
  const grave = pileEl('Graveyard', 0);
  const shock = cardEl(SHOCK.id, 'hand');
  const opt = cardEl(OPT.id, 'hand');
  const handRow = shock.closest('.overflow-x-auto');
  const stack = cardEl(COUNTER.id, 'stack').closest('.min-h-0.relative');
  layoutBoxes([
    [(el) => el === ownBf || el === ownBf.firstElementChild, BF_BOX],
    [(el) => el === grave, GRAVE_BOX],
    [(el) => el === stack, STACK_BOX],
    [(el) => el === handRow, HAND_BOX],
    [(el) => el === shock, { left: 0, top: 500, width: 72, height: 100 }],
    [(el) => el === opt, { left: 80, top: 500, width: 72, height: 100 }],
  ]);
  return webClient.request.game;
}

function trackWindowListeners() {
  const live = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const add = window.addEventListener.bind(window);
  const remove = window.removeEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, listener, options) => {
    if (listener) {
      live.set(type, (live.get(type) ?? new Set()).add(listener));
    }
    add(type, listener, options);
  });
  vi.spyOn(window, 'removeEventListener').mockImplementation((type, listener, options) => {
    if (listener) {
      live.get(type)?.delete(listener);
    }
    remove(type, listener, options);
  });
  return (type: string) => live.get(type)?.size ?? 0;
}

const ghosts = () => document.querySelectorAll('[data-drag-ghost]');

async function dragThrough(
  source: Element,
  from: { x: number; y: number },
  to: { x: number; y: number },
  during: () => void,
) {
  act(() => {
    fireEvent.pointerDown(source, { button: 0, clientX: from.x, clientY: from.y });
  });
  act(() => {
    fireEvent.pointerMove(window, { clientX: to.x, clientY: to.y });
  });
  during();
  await act(async () => {
    fireEvent.pointerUp(window, { button: 0, clientX: to.x, clientY: to.y });
  });
}

const finger = (
  type: 'pointerDown' | 'pointerMove' | 'pointerUp',
  pointerId: number,
  { x, y }: { x: number; y: number },
  on: Element | Window = window,
  isPrimary = false,
) => act(async () => {
  fireEvent[type](on, {
    button: type === 'pointerMove' ? -1 : 0, pointerId, pointerType: 'touch', isPrimary, clientX: x, clientY: y,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('seat drags on the game DnD coordinator', () => {
  it.each([
    ['hand → hand', SHOCK.id, 'hand', { x: 10, y: 510 }, { x: 200, y: 550 },
      { startZone: ZoneName.HAND, targetZone: ZoneName.HAND, x: 1 }],
    ['hand → stack', SHOCK.id, 'hand', { x: 10, y: 510 }, { x: 1150, y: 390 },
      { startZone: ZoneName.HAND, targetZone: ZoneName.STACK, x: 1 }],
    ['battlefield → graveyard', BOLT.id, 'battlefield', { x: 50, y: 50 }, { x: 1000, y: 250 },
      { startZone: ZoneName.TABLE, targetZone: ZoneName.GRAVE }],
    ['stack → graveyard', COUNTER.id, 'stack', { x: 1110, y: 10 }, { x: 1000, y: 250 },
      { startZone: ZoneName.STACK, targetZone: ZoneName.GRAVE }],
  ] as const)('%s: one command, one sensor listener, ghost and cursor cleaned up', async (_label, cardId, zone, from, to, move) => {
    const game = await renderLaidOut();
    const live = trackWindowListeners();

    await dragThrough(cardEl(cardId, zone), from, to, () => {
      expect(live('pointermove')).toBe(1);
      expect(live('pointerup')).toBe(1);
      expect(ghosts()).toHaveLength(1);
      expect(document.body.style.cursor).toBe('grabbing');
    });

    expect(game.moveCard).toHaveBeenCalledTimes(1);
    expect(vi.mocked(game.moveCard).mock.calls[0][1]).toMatchObject({ ...move, cardsToMove: { card: [{ cardId }] } });
    expect(live('pointermove')).toBe(0);
    expect(live('pointerup')).toBe(0);
    expect(ghosts()).toHaveLength(0);
    expect(document.body.style.cursor).toBe('');
  });

  const OVER_HAND = { x: 200, y: 550 };
  const OVER_GRAVE = { x: 1000, y: 250 };
  it.each([
    ['the graveyard, not the hand it left', OVER_HAND, OVER_GRAVE, [{ targetZone: ZoneName.GRAVE }]],
    ['the stack, not the hand it left', OVER_HAND, { x: 1150, y: 390 }, [{ targetZone: ZoneName.STACK, x: 1 }]],
    ['its new place in the hand, not the graveyard it left', OVER_GRAVE, OVER_HAND, [{ targetZone: ZoneName.HAND, x: 1 }]],
    ['nowhere, when it left the hand for the space outside every zone', OVER_HAND, { x: 2000, y: 2000 }, []],
  ])('a card released before the board redraws goes to %s', async (_where, left, released, sent) => {
    const game = await renderLaidOut();
    act(() => {
      fireEvent.pointerDown(cardEl(SHOCK.id, 'hand'), { button: 0, clientX: 10, clientY: 510 });
    });
    act(() => {
      fireEvent.pointerMove(window, { clientX: left.x, clientY: left.y });
    });
    // React holds its renders until the outer act ends, so none comes between the two events.
    await act(async () => {
      fireEvent.pointerMove(window, { clientX: released.x, clientY: released.y });
      fireEvent.pointerUp(window, { button: 0, clientX: released.x, clientY: released.y });
    });

    expect(vi.mocked(game.moveCard).mock.calls.map(([, params]) => params)).toEqual(
      sent.map((move) => expect.objectContaining({ startZone: ZoneName.HAND, cardsToMove: { card: [{ cardId: SHOCK.id }] }, ...move })),
    );
    expect(ghosts()).toHaveLength(0);
    expect(document.body.style.cursor).toBe('');
  });

  it('library pile → hand moves the hidden top card by position', async () => {
    const game = await renderLaidOut();
    const live = trackWindowListeners();

    await dragThrough(pileEl('Library', 0), { x: 5, y: 5 }, { x: 200, y: 550 }, () => {
      expect(live('pointermove')).toBe(1);
      expect(ghosts()).toHaveLength(1);
      expect(ghosts()[0].querySelector('img')).not.toBeNull();
    });

    expect(game.moveCard).toHaveBeenCalledTimes(1);
    expect(vi.mocked(game.moveCard).mock.calls[0][1]).toMatchObject({
      startZone: ZoneName.DECK,
      cardsToMove: { card: [{ cardId: 0 }] },
      targetZone: ZoneName.HAND,
      x: 2,
    });
  });

  it('graveyard pile → hand moves the top card to the insertion index', async () => {
    const game = await renderLaidOut();
    const live = trackWindowListeners();

    await dragThrough(pileEl('Graveyard', 0), { x: 1000, y: 220 }, { x: 200, y: 550 }, () => {
      expect(live('pointermove')).toBe(1);
      expect(ghosts()).toHaveLength(1);
    });

    expect(game.moveCard).toHaveBeenCalledTimes(1);
    expect(vi.mocked(game.moveCard).mock.calls[0][1]).toMatchObject({
      startZone: ZoneName.GRAVE,
      cardsToMove: { card: [{ cardId: DURESS.id }] },
      targetZone: ZoneName.HAND,
      x: 2,
    });
    expect(live('pointermove')).toBe(0);
  });

  it('the graveyard view drags its cards onto the battlefield; a drop back on it is a no-op', async () => {
    const game = await renderLaidOut();
    openContextMenu(pileEl('Graveyard', 0));
    chooseMenuPath('View graveyard');
    const dialogCard = document.querySelector<HTMLElement>(
      `.pointer-events-auto.resize [data-card-id="${DURESS.id}"]`,
    )!;
    expect(dialogCard).not.toBeNull();

    await dragThrough(dialogCard, { x: 5, y: 5 }, { x: 300, y: 100 }, () => {
      expect(ghosts()).toHaveLength(1);
    });

    expect(game.moveCard).toHaveBeenCalledTimes(1);
    expect(vi.mocked(game.moveCard).mock.calls[0][1]).toMatchObject({
      startZone: ZoneName.GRAVE,
      cardsToMove: { card: [{ cardId: DURESS.id }] },
      targetZone: ZoneName.TABLE,
    });
  });

  it('re-slots a battlefield selection on its own board with one command per card', async () => {
    const game = await renderLaidOut();
    const click = (el: Element, ctrlKey = false) => {
      act(() => {
        fireEvent.pointerDown(el, { button: 0, clientX: 50, clientY: 50 });
      });
      act(() => {
        fireEvent.pointerUp(window, { button: 0, clientX: 50, clientY: 50, ctrlKey });
      });
    };
    click(cardEl(BOLT.id, 'battlefield'));
    click(cardEl(OGRE.id, 'battlefield'), true);
    expect(game.moveCard).not.toHaveBeenCalled();

    await dragThrough(cardEl(BOLT.id, 'battlefield'), { x: 50, y: 50 }, { x: 400, y: 300 }, () => {
      expect(ghosts()).toHaveLength(2);
    });

    const moves = vi.mocked(game.moveCard).mock.calls.map(([, params]) => params);
    expect(moves.map((m) => [m.startZone, m.targetZone, m.cardsToMove?.card?.map((c) => c.cardId)])).toEqual([
      [ZoneName.TABLE, ZoneName.TABLE, [BOLT.id]],
      [ZoneName.TABLE, ZoneName.TABLE, [OGRE.id]],
    ]);
  });

  it.each([
    ['press', { x: 11, y: 511 }],
    ['drag', { x: 300, y: 300 }],
  ])('a second finger on another card during a %s changes nothing, and the next drag is its own', async (_stage, held) => {
    const game = await renderLaidOut();
    const sent = () => vi.mocked(game.moveCard).mock.calls.map(([, move]) =>
      [move.startZone, move.targetZone, move.cardsToMove?.card?.map((c) => c.cardId)]);

    await finger('pointerDown', 1, { x: 10, y: 510 }, cardEl(SHOCK.id, 'hand'));
    await finger('pointerMove', 1, held);
    await finger('pointerDown', 2, { x: 50, y: 50 }, cardEl(BOLT.id, 'battlefield'));
    await finger('pointerMove', 2, { x: 1000, y: 250 });
    await finger('pointerUp', 2, { x: 1000, y: 250 });
    expect(sent()).toEqual([]);

    await finger('pointerMove', 1, { x: 1150, y: 390 });
    await finger('pointerUp', 1, { x: 1150, y: 390 });
    expect(sent()).toEqual([[ZoneName.HAND, ZoneName.STACK, [SHOCK.id]]]);

    await finger('pointerDown', 3, { x: 50, y: 50 }, cardEl(BOLT.id, 'battlefield'));
    await finger('pointerMove', 3, { x: 1000, y: 250 });
    await finger('pointerUp', 3, { x: 1000, y: 250 });
    expect(sent().slice(1)).toEqual([[ZoneName.TABLE, ZoneName.GRAVE, [BOLT.id]]]);
  });

  it.each([
    ['press', 'a new id', { x: 11, y: 511 }, 2],
    ['drag', 'a new id', { x: 1150, y: 390 }, 2],
    ['press', 'the same id', { x: 11, y: 511 }, 1],
    ['drag', 'the same id', { x: 1150, y: 390 }, 1],
  ])('a %s whose release was lost is dropped for the next, with %s, which drags its own card', async (_stage, _id, held, next) => {
    const game = await renderLaidOut();
    await finger('pointerDown', 1, { x: 10, y: 510 }, cardEl(SHOCK.id, 'hand'), true);
    await finger('pointerMove', 1, held, window, true);

    await finger('pointerDown', next, { x: 50, y: 50 }, cardEl(BOLT.id, 'battlefield'), true);
    expect(ghosts()).toHaveLength(0);
    await finger('pointerMove', next, { x: 1000, y: 250 }, window, true);
    expect(ghosts()).toHaveLength(1);
    await finger('pointerUp', next, { x: 1000, y: 250 }, window, true);

    expect(game.moveCard).toHaveBeenCalledTimes(1);
    expect(vi.mocked(game.moveCard).mock.calls[0][1]).toMatchObject({
      startZone: ZoneName.TABLE, targetZone: ZoneName.GRAVE, cardsToMove: { card: [{ cardId: BOLT.id }] },
    });
  });

  it('previews the landing slot on the board under the drag, and clears it on drop', async () => {
    await renderLaidOut();
    const preview = () => battlefieldEl(1).querySelectorAll('[data-drop-preview]');

    await dragThrough(cardEl(SHOCK.id, 'hand'), { x: 10, y: 510 }, { x: 15, y: 20 }, () => {
      expect(preview()).toHaveLength(1);
    });

    expect(preview()).toHaveLength(0);
  });

  it('hides the dragged hand card while the ghost carries it', async () => {
    await renderLaidOut();

    await dragThrough(cardEl(SHOCK.id, 'hand'), { x: 10, y: 510 }, { x: 400, y: 200 }, () => {
      expect(cardEl(SHOCK.id, 'hand')).toHaveStyle({ opacity: '0' });
    });
  });
});
