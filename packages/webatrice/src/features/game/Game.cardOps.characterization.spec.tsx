// Characterization barrier for the card-ops and targeting seam (aud2 R1).
//
// These specs pin, through <Game /> with real Redux state, the real seat ports
// and a mock WebClient, what every seat shortcut action, every battlefield card
// menu action and both arrow paths (the right-button drag and the menu's
// "Draw arrow..." / "Attach to card..." picks) send TODAY. The refactor moves
// that behaviour into battlefieldSelectionOps / useBattlefieldCardOps and one
// pending-target owner; a failure here means it changed behaviour, not that the
// spec needs updating. Assertions are on the wire (`webClient.request.game.*`).

import './__test-utils__/mockGameNavigationAndDock';
import { create } from '@bufbuild/protobuf';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { games, Phase } from '@cockatrice/datatrice';
import { makeArrow, makeCard } from '@cockatrice/datatrice/testing';
import { ZoneName } from '@cockatrice/sockatrice';
import { CardAttribute, Command_IncCounter_ext, Event_SetCounterSchema } from '@cockatrice/sockatrice/generated';

import { ArrowColor, PREFERENCE_DEFAULTS } from '@app/types';
import { usePreference } from '../../hooks/useSettings';
import { lookupCard, lookupCards } from '../../services/cards/catalog/lookup';
import { createMockWebClient, renderWithProviders } from '../../__test-utils__';
import {
  buildSeatGameState,
  cardEl,
  chooseMenuPath,
  expectBeforeAndAfterCardLookups,
  LIFE_COUNTER_ID,
  MANA_COUNTER_IDS,
  openContextMenu,
  pileEl,
  pointerDrag,
  type SeatGameSpec,
} from './__test-utils__/seatFixtures';
import { SEAT_SHORTCUT_ACTIONS, type SeatShortcutActionId, type SeatShortcutRegistry } from './components/ui/SeatShortcutsContext';
import Game from './Game';

const captured = vi.hoisted(() => ({ registry: null as SeatShortcutRegistry | null }));

vi.mock('./components/ui/SeatShortcutsContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./components/ui/SeatShortcutsContext')>();
  return {
    ...actual,
    createSeatShortcutRegistry: () => {
      const registry = actual.createSeatShortcutRegistry();
      captured.registry = registry;
      return registry;
    },
  };
});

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

vi.mock('../../services/dexie/DexieDTOs/CardDTO', () => {
  // The three hand-sort choices must each produce a different order.
  const sortProps = new Map([
    ['Alpha', { maintype: { value: 'Sorcery' }, cmc: { value: '2' } }],
    ['Beta', { maintype: { value: 'Artifact' }, cmc: { value: '3' } }],
  ]);
  const get = vi.fn(async (name: string) => ({
    tablerow: { value: '1' },
    prop: { value: { pt: { value: '2/2' }, ...sortProps.get(name) } },
  }));
  return { CardDTO: { get } };
});

const OGRE = makeCard({ id: 10, name: 'Ogre', x: 0, y: 0, pt: '3/3', counterList: [{ id: 0, value: 2 }, { id: 1, value: 1 }] });
const MORPH = makeCard({ id: 11, name: 'Morph', x: 3, y: 0, faceDown: true });
const WALL = makeCard({ id: 12, name: 'Wall', x: 0, y: 2, pt: '0/4', annotation: 'note', doesntUntap: true });
const SHOCK = makeCard({ id: 30, name: 'Shock' });
const BEAR = makeCard({ id: 20, name: 'Bear', x: 0, y: 0, pt: '2/2' });

const SPEC: SeatGameSpec = {
  localPlayerId: 1,
  seats: [
    { playerId: 1, table: [OGRE, MORPH, WALL], hand: [SHOCK], deckCount: 40 },
    { playerId: 2, table: [BEAR], handCount: 5, deckCount: 33 },
  ],
};

const OWN_ARROW = makeArrow({ id: 7, startPlayerId: 1, startCardId: 10, targetPlayerId: 2, targetCardId: 20 });

function renderGame(spec: SeatGameSpec = SPEC) {
  const webClient = createMockWebClient();
  const preloadedState = buildSeatGameState(spec);
  preloadedState.games!.games![1]!.players![1]!.arrows = { [OWN_ARROW.id]: OWN_ARROW };
  const utils = renderWithProviders(<Game />, { preloadedState, webClient });
  return { ...utils, game: webClient.request.game };
}

// The shortcut and menu cases that check commands before lookups complete
// use renderGame directly and settle those lookups after the interaction.
function renderReadyGame(spec: SeatGameSpec = SPEC) {
  return act(async () => renderGame(spec));
}

type GameRequests = ReturnType<typeof createMockWebClient>['request']['game'];

function wire(game: GameRequests) {
  return Object.entries(game).flatMap(([method, fn]) =>
    vi.isMockFunction(fn)
      ? fn.mock.calls.map(([, params, ...rest], index) => {
        if (method === 'moveCardAndShuffle') {
          return { order: fn.mock.invocationCallOrder[index], call: [method, params, ...rest] };
        }
        const extra = rest.filter((arg) => arg !== undefined);
        return {
          order: fn.mock.invocationCallOrder[index],
          call: extra.length ? [method, params, ...extra.map((arg) => (typeof arg === 'object' ? 'options' : arg))] : [method, params],
        };
      })
      : [],
  ).sort((a, b) => a.order - b.order).map(({ call }) => call);
}

function expectStableWire(game: GameRequests, expected: unknown[]) {
  return expectBeforeAndAfterCardLookups(() => expect(wire(game)).toEqual(expected));
}

const TO_LIBRARY_TOP = [
  'moveCardAndShuffle', moveFromTable([10, 11], ZoneName.DECK, 0, false), { zoneName: ZoneName.DECK, start: 0, end: 1 },
];
const TO_LIBRARY_BOTTOM = [
  'moveCardAndShuffle', moveFromTable([10, 11], ZoneName.DECK, 0, true), { zoneName: ZoneName.DECK, start: -2, end: -1 },
];

function click(el: Element, init: { ctrlKey?: boolean } = {}) {
  act(() => {
    fireEvent.pointerDown(el, { button: 0, clientX: 50, clientY: 50 });
  });
  act(() => {
    fireEvent.pointerUp(window, { button: 0, clientX: 50, clientY: 50, ...init });
  });
}

function selectOgreAndMorph() {
  click(cardEl(OGRE.id, 'battlefield'));
  click(cardEl(MORPH.id, 'battlefield'), { ctrlKey: true });
}

const selectedCards = () =>
  Array.from(document.querySelectorAll('[data-card][data-selected]')).map(
    (el) => `${el.getAttribute('data-zone')}:${el.getAttribute('data-card-id')}`,
  );

const dialogNames = () =>
  screen.queryAllByRole('dialog').map(
    (d) => d.getAttribute('aria-label') ?? document.getElementById(d.getAttribute('aria-labelledby') ?? '')?.textContent,
  );

function runShortcut(id: SeatShortcutActionId) {
  let ran = false;
  act(() => {
    ran = captured.registry?.run(id) ?? false;
  });
  return ran;
}

const table = (cardId: number) => ({ zone: ZoneName.TABLE, cardId });
const attr = (cardId: number, attribute: CardAttribute, attrValue: string) =>
  ['setCardAttr', { ...table(cardId), attribute, attrValue }];

afterEach(() => {
  captured.registry = null;
  vi.restoreAllMocks();
  vi.mocked(usePreference).mockImplementation(
    ((key: keyof typeof PREFERENCE_DEFAULTS) => PREFERENCE_DEFAULTS[key]) as typeof usePreference,
  );
});

describe('seat shortcut actions, with Ogre and the face-down Morph selected', () => {
  const EXPECTED: Record<SeatShortcutActionId, {
    wire?: unknown[];
    dialogs?: unknown[];
    selected?: string[];
    promptLabel?: string;
    afterMove?: unknown[];
  }> = {
    'game.mulligan': { dialogs: ['Draw hand'] },
    'game.setLife': { dialogs: ['Set life total'] },
    'game.removeLocalArrows': { wire: [['deleteArrow', { arrowId: 7 }]] },
    'game.doesntUntap': {
      wire: [attr(10, CardAttribute.AttrDoesntUntap, '1'), attr(11, CardAttribute.AttrDoesntUntap, '1')],
    },
    'game.moveTopUntil': { dialogs: ['Put top cards on stack until…'] },
    'game.alwaysRevealTopCard': { wire: [['changeZoneProperties', { zoneName: ZoneName.DECK, alwaysRevealTopCard: true }]] },
    'game.alwaysLookAtTopCard': { wire: [['changeZoneProperties', { zoneName: ZoneName.DECK, alwaysLookAtTopCard: true }]] },
    'game.viewTopCards': { dialogs: ['View top cards of library'] },
    'game.viewBottomCards': { dialogs: ['View bottom cards of library'] },
    'game.createToken': { dialogs: ['Create token'] },
    'game.createAnotherToken': { wire: [['createToken', {
      zone: ZoneName.TABLE, cardName: 'Goblin', cardProviderId: '', color: 'w', pt: '1/1',
      annotation: 'ETB', destroyOnZoneChange: true, faceDown: false, x: -1, y: 1,
    }]] },
    'game.drawArrow': {},
    'game.resetPT': { wire: [setPT(10, '')] },
    'game.reduceLifeByPower': { wire: [['incCounter', { counterId: LIFE_COUNTER_ID, delta: -3 }, 'options']] },
    'game.addStormCounter': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.storm, delta: 1 }, 'options']] },
    'game.removeStormCounter': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.storm, delta: -1 }, 'options']] },
    'game.setStormCounter': { dialogs: ['Set counter'] },
    'game.attachCard': {},
    'game.peekCard': { wire: [['bulkPeek', [{ ownerPlayerId: 1, zone: ZoneName.TABLE, card: { id: 11 } }], 1]] },
    'game.flipCard': {
      wire: [
        ['flipCard', { ...table(10), faceDown: true }],
        ['flipCard', { ...table(11), faceDown: true }],
      ],
    },
    'game.unattachCard': {
      wire: [
        ['attachCard', { startZone: ZoneName.TABLE, cardId: 10 }],
        ['attachCard', { startZone: ZoneName.TABLE, cardId: 11 }],
      ],
    },
    'game.moveSelectedToGrave': { wire: [['moveCard', moveFromTable([10, 11], ZoneName.GRAVE, 0, false)]] },
    'game.setCardPT': { dialogs: ['Change power/toughness'] },
    'game.incP': { wire: [setPT(10, '4/3'), setPT(11, '1/0')] },
    'game.decP': { wire: [setPT(10, '2/3'), setPT(11, '-1/0')] },
    'game.incT': { wire: [setPT(10, '3/4'), setPT(11, '0/1')] },
    'game.decT': { wire: [setPT(10, '3/2'), setPT(11, '0/-1')] },
    'game.incPT': { wire: [setPT(10, '4/4'), setPT(11, '1/1')] },
    'game.decPT': { wire: [setPT(10, '2/2'), setPT(11, '-1/-1')] },
    'game.selectAllBattlefield': { selected: ['battlefield:10', 'battlefield:11', 'battlefield:12'] },
    'game.selectRowBattlefield': { selected: ['battlefield:10', 'battlefield:11'] },
    'game.selectColumnBattlefield': { selected: ['battlefield:10', 'battlefield:12'] },
    'game.addCounterA': { wire: [['bulkSetCardCounterEntries', counters([10, 0, 3], [11, 0, 1])]] },
    'game.removeCounterA': { wire: [['bulkSetCardCounterEntries', counters([10, 0, 1])]] },
    'game.setCounterA': { dialogs: ['Set counter A'] },
    'game.addCounterB': { wire: [['bulkSetCardCounterEntries', counters([10, 1, 2], [11, 1, 1])]] },
    'game.removeCounterB': { wire: [['bulkSetCardCounterEntries', counters([10, 1, 0])]] },
    'game.setCounterB': { dialogs: ['Set counter B'] },
    'game.addCounterC': { wire: [['bulkSetCardCounterEntries', counters([10, 2, 1], [11, 2, 1])]] },
    'game.removeCounterC': { wire: [['bulkSetCardCounterEntries', counters([10, 2, 2])]] },
    'game.setCounterC': { dialogs: ['Set counter C'] },
    'game.incrementAllCardCounters': { wire: [['bulkSetCardCounterEntries', counters([10, 0, 3], [10, 1, 2])]] },
    'game.setAnnotation': { dialogs: ['Set annotation'] },
    'game.moveSelectedToLibraryBottom': { wire: [TO_LIBRARY_BOTTOM] },
    'game.cloneCard': {
      wire: [
        ['createToken', clone('Ogre', '3/3')],
        ['createToken', clone('Morph', '')],
      ],
    },
    'game.revealSelectedToAll': {},
    'game.tapCard': {
      wire: [
        [...attr(10, CardAttribute.AttrTapped, '1'), 'options'],
        [...attr(11, CardAttribute.AttrTapped, '1'), 'options'],
      ],
    },
    'game.playCard': {},
    'game.playCardFaceDown': {},
    'game.createRelatedTokens': {},
    'game.moveSelectedToExile': { wire: [['moveCard', moveFromTable([10, 11], ZoneName.EXILE, 0, false)]] },
    'game.moveSelectedToHand': { wire: [['moveCard', moveFromTable([10, 11], ZoneName.HAND, 0, false)]] },
    'game.moveSelectedToLibraryTop': { wire: [TO_LIBRARY_TOP] },
    'game.moveSelectedToBattlefield': { wire: [['moveCard', moveFromTable([10, 11], ZoneName.TABLE, 0, false)]] },
    'game.viewHand': { dialogs: ['Hand — P1'] },
    'game.viewExile': { dialogs: ['Exile — P1'] },
    'game.sortHandByName': {},
    'game.sortHandByManaValue': {},
    'game.revealHandToAll': { wire: [['revealCards', { zoneName: ZoneName.HAND }]] },
    'game.revealRandomHandCardToAll': { wire: [['revealCards', { zoneName: ZoneName.HAND, cardId: [-2] }]] },
    'game.moveTopToPlayFaceDown': { wire: [['moveCard', moveFromDeck({ cardId: 0, faceDown: true }, ZoneName.TABLE, -1)]] },
    'game.moveTopNToGraveFaceDown': {
      dialogs: ['Move top cards to Graveyard'],
      afterMove: [['moveCard', moveFromDeck([{ cardId: 1, faceDown: true }, { cardId: 0, faceDown: true }], ZoneName.GRAVE, 0)]],
    },
    'game.moveTopToExile': { wire: [['moveCard', moveFromDeck({ cardId: 0 }, ZoneName.EXILE, 0)]] },
    'game.moveTopNToExile': {
      dialogs: ['Move top cards to Exile'],
      afterMove: [['moveCard', moveFromDeck([{ cardId: 1 }, { cardId: 0 }], ZoneName.EXILE, 0)]],
    },
    'game.moveTopNToExileFaceDown': {
      dialogs: ['Move top cards to Exile'],
      afterMove: [['moveCard', moveFromDeck([{ cardId: 1, faceDown: true }, { cardId: 0, faceDown: true }], ZoneName.EXILE, 0)]],
    },
    'game.moveTopToBottom': { wire: [['moveCard', moveFromDeck({ cardId: 0 }, ZoneName.DECK, -1)]] },
    'game.moveBottomToPlay': { wire: [['moveCard', moveFromDeck({ cardId: 39 }, ZoneName.STACK, -1)]] },
    'game.moveBottomToPlayFaceDown': { wire: [['moveCard', moveFromDeck({ cardId: 39, faceDown: true }, ZoneName.TABLE, -1)]] },
    'game.moveBottomToGrave': { wire: [['moveCard', moveFromDeck({ cardId: 39 }, ZoneName.GRAVE, 0)]] },
    'game.moveBottomNToGrave': {
      dialogs: ['Move bottom cards to Graveyard'],
      afterMove: [['moveCard', moveFromDeck([{ cardId: 38 }, { cardId: 39 }], ZoneName.GRAVE, 0)]],
    },
    'game.moveBottomNToGraveFaceDown': {
      dialogs: ['Move bottom cards to Graveyard'],
      afterMove: [['moveCard', moveFromDeck([{ cardId: 38, faceDown: true }, { cardId: 39, faceDown: true }], ZoneName.GRAVE, 0)]],
    },
    'game.moveBottomToExile': { wire: [['moveCard', moveFromDeck({ cardId: 39 }, ZoneName.EXILE, 0)]] },
    'game.moveBottomNToExile': {
      dialogs: ['Move bottom cards to Exile'],
      afterMove: [['moveCard', moveFromDeck([{ cardId: 38 }, { cardId: 39 }], ZoneName.EXILE, 0)]],
    },
    'game.moveBottomNToExileFaceDown': {
      dialogs: ['Move bottom cards to Exile'],
      afterMove: [['moveCard', moveFromDeck([{ cardId: 38, faceDown: true }, { cardId: 39, faceDown: true }], ZoneName.EXILE, 0)]],
    },
    'game.moveBottomToTop': { wire: [['moveCard', moveFromDeck({ cardId: 39 }, ZoneName.DECK, 0)]] },
    'game.drawBottomCard': { wire: [['moveCard', moveFromDeck({ cardId: 39 }, ZoneName.HAND, 0)]] },
    'game.drawBottomCards': { dialogs: ['Draw bottom cards'] },
    'game.shuffleTopCards': { dialogs: ['Shuffle top cards of library'] },
    'game.shuffleBottomCards': { dialogs: ['Shuffle bottom cards of library'] },
    'game.addCounterD': { wire: [['bulkSetCardCounterEntries', counters([10, 3, 1], [11, 3, 1])]] },
    'game.removeCounterD': { wire: [['bulkSetCardCounterEntries', counters([10, 3, 0])]] },
    'game.setCounterD': { dialogs: ['Set counter D'] },
    'game.addCounterE': { wire: [['bulkSetCardCounterEntries', counters([10, 4, 1], [11, 4, 1])]] },
    'game.removeCounterE': { wire: [['bulkSetCardCounterEntries', counters([10, 4, 1])]] },
    'game.setCounterE': { dialogs: ['Set counter E'] },
    'game.addCounterF': { wire: [['bulkSetCardCounterEntries', counters([10, 5, 1], [11, 5, 1])]] },
    'game.removeCounterF': { wire: [['bulkSetCardCounterEntries', counters([10, 5, 3])]] },
    'game.setCounterF': { dialogs: ['Set counter F'] },
    'game.incLife': { wire: [['incCounter', { counterId: LIFE_COUNTER_ID, delta: 1 }, 'options']] },
    'game.decLife': { wire: [['incCounter', { counterId: LIFE_COUNTER_ID, delta: -1 }, 'options']] },
    'game.incManaCounterW': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.w, delta: 1 }, 'options']] },
    'game.decManaCounterW': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.w, delta: -1 }, 'options']] },
    'game.setManaCounterW': { dialogs: ['Set counter'], promptLabel: 'White' },
    'game.incManaCounterU': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.u, delta: 1 }, 'options']] },
    'game.decManaCounterU': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.u, delta: -1 }, 'options']] },
    'game.setManaCounterU': { dialogs: ['Set counter'], promptLabel: 'Blue' },
    'game.incManaCounterB': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.b, delta: 1 }, 'options']] },
    'game.decManaCounterB': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.b, delta: -1 }, 'options']] },
    'game.setManaCounterB': { dialogs: ['Set counter'], promptLabel: 'Black' },
    'game.incManaCounterR': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.r, delta: 1 }, 'options']] },
    'game.decManaCounterR': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.r, delta: -1 }, 'options']] },
    'game.setManaCounterR': { dialogs: ['Set counter'], promptLabel: 'Red' },
    'game.incManaCounterG': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.g, delta: 1 }, 'options']] },
    'game.decManaCounterG': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.g, delta: -1 }, 'options']] },
    'game.setManaCounterG': { dialogs: ['Set counter'], promptLabel: 'Green' },
    'game.incManaCounterX': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.x, delta: 1 }, 'options']] },
    'game.decManaCounterX': { wire: [['incCounter', { counterId: MANA_COUNTER_IDS.x, delta: -1 }, 'options']] },
    'game.setManaCounterX': { dialogs: ['Set counter'], promptLabel: 'Colorless' },
    'game.flowP': { wire: [setPT(10, '4/2'), setPT(11, '1/-1')] },
    'game.flowT': { wire: [setPT(10, '2/4'), setPT(11, '-1/1')] },
  };

  // Only Ogre has the counter being removed. The selected Morph must be skipped.
  const removalCounters: Partial<Record<SeatShortcutActionId, { id: number; value: number }>> = {
    'game.removeCounterC': { id: 2, value: 3 },
    'game.removeCounterD': { id: 3, value: 1 },
    'game.removeCounterE': { id: 4, value: 2 },
    'game.removeCounterF': { id: 5, value: 4 },
  };

  function shortcutOutcome(game: GameRequests) {
    return { wire: wire(game), dialogs: dialogNames(), selected: selectedCards() };
  }

  function expectedOutcome(id: SeatShortcutActionId) {
    const { wire: calls = [], dialogs = [], selected = ['battlefield:10', 'battlefield:11'] } = EXPECTED[id];
    return { wire: calls, dialogs, selected };
  }

  // These need their own board: they change the selection, start a pick that
  // stays open, or need different cards or an earlier token.
  const needsOwnBoard = (id: SeatShortcutActionId) => EXPECTED[id].selected !== undefined || id in removalCounters
    || id === 'game.drawArrow' || id === 'game.attachCard' || id === 'game.createAnotherToken';

  // Mounting the game dominates these checks, so the rest share a board until a
  // command changes the game optimistically. Each outcome also checks that the
  // one before left no command, dialog or selection behind.
  const sharedBoardActions = SEAT_SHORTCUT_ACTIONS.filter((id) => !needsOwnBoard(id));
  const batches: SeatShortcutActionId[][] = [];
  for (let start = 0; start < sharedBoardActions.length; start += 20) {
    batches.push(sharedBoardActions.slice(start, start + 20));
  }

  it.each(batches.map((ids, i) => ({ ids, batch: i + 1 })))('send their command or open their dialog, batch $batch', async ({ ids }) => {
    const mountBoard = async () => {
      const board = await renderReadyGame();
      selectOgreAndMorph();
      return { ...board, before: board.store.getState().games };
    };
    let board = await mountBoard();
    for (const id of ids) {
      await act(async () => {
        expect.soft(runShortcut(id), id).toBe(true);
      });
      const { promptLabel, afterMove } = EXPECTED[id];
      expect.soft(shortcutOutcome(board.game), id).toEqual(expectedOutcome(id));
      if (promptLabel) {
        expect.soft(screen.queryByRole('textbox', { name: promptLabel }), `${id} is labelled ${promptLabel}`).not.toBeNull();
      }
      const dialog = screen.queryByRole('dialog');
      if (dialog && afterMove) {
        fireEvent.change(within(dialog).getByRole('spinbutton'), { target: { value: '2' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));
        expect.soft(wire(board.game), id).toEqual(afterMove);
      } else if (dialog) {
        await act(async () => {
          fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        });
      }
      // On a timeout, the next line reports the dialog and the batch carries on.
      await waitFor(() => expect(dialogNames()).toEqual([])).catch(() => {});
      expect.soft(dialogNames(), `${id} closed its dialog`).toEqual([]);
      if (!dialogNames().length && board.store.getState().games === board.before) {
        vi.clearAllMocks();
      } else {
        board.unmount();
        games.clearOptimistic();
        board = await mountBoard();
      }
    }
  });

  it.each(SEAT_SHORTCUT_ACTIONS.filter(needsOwnBoard).map((id) => [id]))('%s', async (id) => {
    const counter = removalCounters[id];
    const ogre = counter && makeCard({ ...OGRE, counterList: [{ ...OGRE.counterList[0], ...counter }] });
    const spec = ogre
      ? { ...SPEC, seats: [{ ...SPEC.seats[0], table: [ogre, MORPH, WALL] }, SPEC.seats[1]] }
      : SPEC;
    const { game } = renderGame(spec);
    selectOgreAndMorph();
    if (id === 'game.createAnotherToken') {
      runShortcut('game.createToken');
      fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Goblin' } });
      fireEvent.change(screen.getByLabelText('P/T'), { target: { value: '1/1' } });
      fireEvent.change(screen.getByLabelText('Annotation'), { target: { value: 'ETB' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Common.action.create' }));
      });
      expect(game.createToken).toHaveBeenCalledTimes(1);
      vi.clearAllMocks();
    }

    await act(async () => {
      expect(runShortcut(id)).toBe(true);
    });
    expect(shortcutOutcome(game)).toEqual(expectedOutcome(id));
  });

  it('skips removal when neither selected card has the counter', async () => {
    const { game } = renderGame();
    selectOgreAndMorph();
    for (const id of ['game.removeCounterD', 'game.removeCounterE', 'game.removeCounterF'] as const) {
      await act(async () => {
        expect(runShortcut(id)).toBe(true);
      });
      expect(wire(game)).toEqual([]);
      expect(dialogNames()).toEqual([]);
      expect(selectedCards()).toEqual(['battlefield:10', 'battlefield:11']);
    }
  });

  it('covers every seat action', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...SEAT_SHORTCUT_ACTIONS].sort());
  });

  it('creates the anchor\'s related tokens', async () => {
    const unknownCard = vi.mocked(lookupCard).getMockImplementation()!;
    const unknownCards = vi.mocked(lookupCards).getMockImplementation()!;
    const related = [{ name: 'Goblin', origin: 'related' as const, count: '2' }];
    vi.mocked(lookupCard).mockImplementation(async (name) => (name === OGRE.name
      ? { found: true, source: 'dexie', name, typeLine: 'Creature — Ogre', printings: [], related }
      : unknownCard(name)));
    vi.mocked(lookupCards).mockImplementation(async (inputs) => new Map([...await unknownCards(inputs)].map(([name, r]) => [
      name,
      name === 'Goblin' ? { found: true, source: 'dexie', name, power: '1', toughness: '1', colors: ['R'], printings: [] } : r,
    ])));
    try {
      const { game } = await renderReadyGame();
      selectOgreAndMorph();
      expect(vi.mocked(lookupCards).mock.calls.flat(2)).toContain('Goblin');

      expect(runShortcut('game.createRelatedTokens')).toBe(true);

      const goblin = {
        zone: ZoneName.TABLE, cardName: 'Goblin', cardProviderId: '', color: 'r', pt: '1/1', annotation: '',
        destroyOnZoneChange: true, faceDown: false, x: -1, y: 1,
      };
      await vi.waitFor(() => expect(wire(game)).toEqual([['createToken', goblin], ['createToken', goblin]]));
    } finally {
      vi.mocked(lookupCard).mockImplementation(unknownCard);
      vi.mocked(lookupCards).mockImplementation(unknownCards);
    }
  });

  it('does nothing selection-scoped without a battlefield selection', async () => {
    const { game } = await renderReadyGame();
    for (const id of ['game.flipCard', 'game.resetPT', 'game.incPT', 'game.cloneCard', 'game.addCounterA', 'game.attachCard'] as const) {
      runShortcut(id);
    }
    expect(wire(game)).toEqual([]);
  });

  it('increments every existing counter on the whole battlefield without a selection', async () => {
    const { game } = await renderReadyGame();
    runShortcut('game.incrementAllCardCounters');
    expect(wire(game)).toEqual([['bulkSetCardCounterEntries', counters([10, 0, 3], [10, 1, 2])]]);
  });
});

describe('a hand card moved onto the battlefield', () => {
  const SHOCK_TO_TABLE = ['moveCard', {
    startPlayerId: 1,
    startZone: ZoneName.HAND,
    cardsToMove: { card: [{ cardId: SHOCK.id }] },
    targetPlayerId: 1,
    targetZone: ZoneName.TABLE,
    x: -1,
    y: 1,
  }];

  it('sends x = -1 from the move-selected shortcut', async () => {
    const { game } = renderGame();
    click(cardEl(SHOCK.id, 'hand'));
    runShortcut('game.moveSelectedToBattlefield');
    await expectStableWire(game, [[...SHOCK_TO_TABLE, 'options']]);
  });

  it('sends x = -1 from the hand card menu', async () => {
    const { game } = renderGame();
    openContextMenu(cardEl(SHOCK.id, 'hand'));
    chooseMenuPath('Move to', 'Table');
    await act(async () => {});
    await expectStableWire(game, [[...SHOCK_TO_TABLE, 'options']]);
  });
});

function moveFromTable(cardIds: number[], targetZone: string, x: number, isReversed: boolean) {
  return {
    startPlayerId: 1,
    startZone: ZoneName.TABLE,
    cardsToMove: { card: cardIds.map((cardId) => ({ cardId })) },
    targetPlayerId: 1,
    targetZone,
    x,
    y: 0,
    isReversed,
  };
}

function moveFromDeck(
  card: { cardId: number; faceDown?: boolean } | Array<{ cardId: number; faceDown?: boolean }>,
  targetZone: string,
  x: number,
) {
  return {
    startPlayerId: 1,
    startZone: ZoneName.DECK,
    cardsToMove: { card: Array.isArray(card) ? card : [card] },
    targetPlayerId: 1,
    targetZone,
    x,
    y: 0,
  };
}

function counters(...entries: Array<[number, number, number]>) {
  return entries.map(([cardId, counterId, counterValue]) => ({ ownerPlayerId: 1, zone: ZoneName.TABLE, cardId, counterId, counterValue }));
}

function setPT(cardId: number, pt: string) {
  return [...attr(cardId, CardAttribute.AttrPT, pt), 'options'];
}

function clone(name: string, pt: string, y = 0) {
  return { zone: ZoneName.TABLE, cardName: name, cardProviderId: '', color: '', pt, annotation: '', destroyOnZoneChange: true, x: -1, y };
}

// Servatrice numbers cards separately for each player. Both cards here are #10 on P1's board.
async function sameIdAttachment(overrides: Partial<SeatGameSpec> = {}) {
  const attached = makeCard({ ...BEAR, id: OGRE.id, attachPlayerId: 1, attachZone: ZoneName.TABLE, attachCardId: OGRE.id });
  const utils = await renderReadyGame({
    ...SPEC, ...overrides, seats: [SPEC.seats[0], { ...SPEC.seats[1], table: [attached] }],
  });
  const byOwner = (owner: number) =>
    document.querySelector<HTMLElement>(`[data-card-id="${OGRE.id}"][data-card-owner="${owner}"]`)!;
  return { ...utils, parent: byOwner(1), child: byOwner(2) };
}

describe('battlefield card menu actions', () => {
  const OWN: Array<[string[], { wire?: unknown[]; dialogs?: unknown[]; selected?: string[] }]> = [
    [['Tap / Untap'], {
      wire: [
        [...attr(10, CardAttribute.AttrTapped, '1'), 'options'],
        [...attr(11, CardAttribute.AttrTapped, '1'), 'options'],
      ],
    }],
    [['Skip untapping'], {
      wire: [attr(10, CardAttribute.AttrDoesntUntap, '1'), attr(11, CardAttribute.AttrDoesntUntap, '1')],
    }],
    [['Turn Over'], { wire: [['flipCard', { ...table(10), faceDown: true }], ['flipCard', { ...table(11), faceDown: true }]] }],
    [['Clone'], { wire: [['createToken', clone('Ogre', '3/3')], ['createToken', clone('Morph', '')]] }],
    [['Move to', 'Top of library in random order'], { wire: [TO_LIBRARY_TOP] }],
    [['Move to', 'X cards from the top of library...'], { dialogs: ['Place card X cards from top of library'] }],
    [['Move to', 'Bottom of library in random order'], { wire: [TO_LIBRARY_BOTTOM] }],
    [['Move to', 'Table'], { wire: [['moveCard', moveFromTable([10, 11], ZoneName.TABLE, 0, false)]] }],
    [['Move to', 'Hand'], { wire: [['moveCard', moveFromTable([10, 11], ZoneName.HAND, 0, false)]] }],
    [['Move to', 'Graveyard'], { wire: [['moveCard', moveFromTable([10, 11], ZoneName.GRAVE, 0, false)]] }],
    [['Move to', 'Exile'], { wire: [['moveCard', moveFromTable([10, 11], ZoneName.EXILE, 0, false)]] }],
    [['Power / toughness', 'Increase power'], { wire: [setPT(10, '4/3'), setPT(11, '1/0')] }],
    [['Power / toughness', 'Decrease power'], { wire: [setPT(10, '2/3'), setPT(11, '-1/0')] }],
    [['Power / toughness', 'Increase power and decrease toughness'], { wire: [setPT(10, '4/2'), setPT(11, '1/-1')] }],
    [['Power / toughness', 'Increase toughness'], { wire: [setPT(10, '3/4'), setPT(11, '0/1')] }],
    [['Power / toughness', 'Decrease toughness'], { wire: [setPT(10, '3/2'), setPT(11, '0/-1')] }],
    [['Power / toughness', 'Decrease power and increase toughness'], { wire: [setPT(10, '2/4'), setPT(11, '-1/1')] }],
    [['Power / toughness', 'Increase power and toughness'], { wire: [setPT(10, '4/4'), setPT(11, '1/1')] }],
    [['Power / toughness', 'Decrease power and toughness'], { wire: [setPT(10, '2/2'), setPT(11, '-1/-1')] }],
    [['Power / toughness', 'Set power and toughness...'], { dialogs: ['Change power/toughness'] }],
    [['Power / toughness', 'Reset power and toughness'], { wire: [setPT(10, '')] }],
    [['Set annotation...'], { dialogs: ['Set annotation'] }],
    [['Reduce life by power'], { wire: [['incCounter', { counterId: LIFE_COUNTER_ID, delta: -3 }, 'options']] }],
    [['Select All'], { selected: ['battlefield:10', 'battlefield:11', 'battlefield:12'] }],
    [['Select Row'], { selected: ['battlefield:10', 'battlefield:11'] }],
    [['Card counters', 'Add counter (A)'], { wire: [['bulkSetCardCounterEntries', counters([10, 0, 3], [11, 0, 1])]] }],
    [['Card counters', 'Set counters (A)...'], { dialogs: ['Set counter A'] }],
    [['Card counters', 'Add counter (F)'], { wire: [['bulkSetCardCounterEntries', counters([10, 5, 1], [11, 5, 1])]] }],
  ];

  async function expectMenuOutcome(game: GameRequests, expected: { wire: unknown[]; dialogs: unknown[]; selected: string[] }) {
    const outcome = () => ({ wire: wire(game), dialogs: dialogNames(), selected: selectedCards() });
    await expectBeforeAndAfterCardLookups(() => expect(outcome()).toEqual(expected));
  }

  it.each(OWN)('%j', async (path, expected) => {
    const { game } = renderGame();
    selectOgreAndMorph();
    openContextMenu(cardEl(OGRE.id, 'battlefield'));
    chooseMenuPath(...path);

    await expectMenuOutcome(game, {
      wire: expected.wire ?? [],
      dialogs: expected.dialogs ?? [],
      selected: expected.selected ?? ['battlefield:10', 'battlefield:11'],
    });
  });

  it('turns the selection face up from a face-down clicked card', async () => {
    const { game } = await renderReadyGame();
    selectOgreAndMorph();
    openContextMenu(cardEl(MORPH.id, 'battlefield'));
    chooseMenuPath('Turn Over (face up)');
    expect(wire(game)).toEqual([['flipCard', { ...table(10), faceDown: false }], ['flipCard', { ...table(11), faceDown: false }]]);
  });

  it('clones a back-row card onto its own row', async () => {
    const { game } = await renderReadyGame();
    openContextMenu(cardEl(WALL.id, 'battlefield'));
    chooseMenuPath('Clone');
    expect(wire(game)).toEqual([['createToken', { ...clone('Wall', '0/4', 2), annotation: 'note' }]]);
  });

  it('flips each selected card\'s tapped state', async () => {
    const tapped = makeCard({ ...OGRE, tapped: true });
    const { game } = renderGame({ ...SPEC, seats: [{ ...SPEC.seats[0], table: [tapped, MORPH, WALL] }, SPEC.seats[1]] });
    selectOgreAndMorph();
    openContextMenu(cardEl(OGRE.id, 'battlefield'));
    chooseMenuPath('Tap / Untap');
    await expectStableWire(game, [
      [...attr(11, CardAttribute.AttrTapped, '1'), 'options'],
      [...attr(10, CardAttribute.AttrTapped, '0'), 'options'],
    ]);
  });

  it('acts on the clicked card alone when it is outside the selection', async () => {
    const { game } = renderGame();
    selectOgreAndMorph();
    openContextMenu(cardEl(WALL.id, 'battlefield'));
    chooseMenuPath('Skip untapping');
    openContextMenu(cardEl(WALL.id, 'battlefield'));
    chooseMenuPath('Power / toughness', 'Increase power');
    await expectStableWire(game, [attr(12, CardAttribute.AttrDoesntUntap, '0'), setPT(12, '1/4')]);
  });

  it('unattaches every selected card from an attached card\'s menu', async () => {
    const attached = makeCard({ ...WALL, attachPlayerId: 1, attachZone: ZoneName.TABLE, attachCardId: 10 });
    const { game } = await renderReadyGame({
      ...SPEC,
      seats: [{ ...SPEC.seats[0], table: [OGRE, MORPH, attached] }, SPEC.seats[1]],
    });
    openContextMenu(cardEl(WALL.id, 'battlefield'));
    chooseMenuPath('Unattach');
    expect(wire(game)).toEqual([['attachCard', { startZone: ZoneName.TABLE, cardId: 12 }]]);
  });

  it('reduces only my displayed life before the reply when I use an opponent’s card', async () => {
    const { game } = await renderReadyGame();
    const mine = screen.getByRole('spinbutton', { name: 'P1\'s life' });
    const theirs = screen.getByRole('group', { name: 'P2\'s life' });
    openContextMenu(cardEl(BEAR.id, 'battlefield'));
    chooseMenuPath('Reduce life by power');
    expect(wire(game)).toEqual([['incCounter', { counterId: LIFE_COUNTER_ID, delta: -2 }, 'options']]);
    expect.soft(mine).toHaveAttribute('aria-valuenow', '18');
    expect.soft(theirs).toHaveTextContent('20');
    // A response without a counter event rolls the optimistic change back.
    act(() => vi.mocked(game.incCounter).mock.calls[0][2]!.onSuccess!());
    expect(mine).toHaveAttribute('aria-valuenow', '20');
    expect(theirs).toHaveTextContent('20');
  });

  it('sends a judge’s life reduction as the clicked owner, even when both selected cards have the same id', async () => {
    const { game, store, parent, child } = await sameIdAttachment({ judge: true, localPlayerId: 9, spectator: true });
    openContextMenu(child);
    chooseMenuPath('Reduce life by power');
    expect(game.sendGameCommands).toHaveBeenCalledExactlyOnceWith(1, [{
      ext: Command_IncCounter_ext, value: expect.objectContaining({ counterId: LIFE_COUNTER_ID, delta: -2 }), judgeTargetId: 2,
    }]);
    expect(game.incCounter).not.toHaveBeenCalled();
    const life = (id: number) => store.getState().games.games[1].players[id].counters[LIFE_COUNTER_ID].count;
    expect([life(1), life(2)]).toEqual([20, 20]);
    act(() => store.dispatch(games.Actions.counterSet({
      gameId: 1, playerId: 2, data: create(Event_SetCounterSchema, { counterId: LIFE_COUNTER_ID, value: 18 }),
    })));
    expect([life(1), life(2)]).toEqual([20, 18]);

    click(parent);
    click(child, { ctrlKey: true });
    fireEvent.keyDown(parent, { key: 'ContextMenu' });
    chooseMenuPath('Reduce life by power');
    expect(game.sendGameCommands).toHaveBeenLastCalledWith(1, [{
      ext: Command_IncCounter_ext, value: expect.objectContaining({ counterId: LIFE_COUNTER_ID, delta: -5 }), judgeTargetId: 1,
    }]);
  });

  it('requires a clicked owner for a judge reducing life across a mixed selection', async () => {
    const { game, parent, child } = await sameIdAttachment({ judge: true });
    click(child);
    runShortcut('game.reduceLifeByPower');
    expect(game.sendGameCommands).toHaveBeenCalledExactlyOnceWith(1, [{
      ext: Command_IncCounter_ext, value: expect.objectContaining({ delta: -2 }), judgeTargetId: 2,
    }]);
    click(parent, { ctrlKey: true });
    runShortcut('game.reduceLifeByPower');
    expect(game.sendGameCommands).toHaveBeenCalledTimes(1);
    expect(game.incCounter).not.toHaveBeenCalled();
    openContextMenu(child);
    chooseMenuPath('Reduce life by power');
    expect(game.sendGameCommands).toHaveBeenLastCalledWith(1, [{
      ext: Command_IncCounter_ext, value: expect.objectContaining({ delta: -5 }), judgeTargetId: 2,
    }]);
  });

  it('keeps a foreign attachment separate from its same-id parent for clicks, shortcuts and selected totals', async () => {
    const { game, parent, child } = await sameIdAttachment();
    expect(child.style.left).not.toBe(parent.style.left);
    click(child);
    expect(child).toHaveAttribute('aria-selected', 'true');
    expect(parent).toHaveAttribute('aria-selected', 'false');
    runShortcut('game.reduceLifeByPower');
    runShortcut('game.flipCard');
    expect(game.flipCard).not.toHaveBeenCalled();
    openContextMenu(parent);
    chooseMenuPath('Reduce life by power');
    fireEvent.keyDown(parent, { key: ' ' });
    runShortcut('game.reduceLifeByPower');
    fireEvent.keyDown(child, { key: 'ContextMenu' });
    chooseMenuPath('Reduce life by power');
    expect(vi.mocked(game.incCounter).mock.calls.map(([, args]) => args.delta)).toEqual([-2, -3, -5, -5]);
    expect(screen.getByRole('spinbutton', { name: /P1.*life/ })).toHaveAttribute('aria-valuenow', '5');
    expect(screen.getByRole('group', { name: /P2.*life/ })).toHaveTextContent('20');
  });

  const OPPONENT: Array<[string, { wire?: unknown[]; selected?: string[] }]> = [
    ['Clone', { wire: [['createToken', clone('Bear', '2/2')]] }],
    ['Select All', { selected: ['battlefield:20'] }],
    ['Select Row', { selected: ['battlefield:20'] }],
  ];

  it.each(OPPONENT)('opponent card: %s', async (label, expected) => {
    const { game } = renderGame();
    openContextMenu(cardEl(BEAR.id, 'battlefield'));
    chooseMenuPath(label);
    await expectMenuOutcome(game, {
      wire: expected.wire ?? [],
      dialogs: [],
      selected: expected.selected ?? [],
    });
  });
});

describe('arrows and attachments', () => {
  const COUNTERSPELL = makeCard({ id: 21, name: 'Counterspell' });
  const WITH_STACK: SeatGameSpec = {
    ...SPEC,
    seats: [SPEC.seats[0], { ...SPEC.seats[1], stack: [COUNTERSPELL] }],
  };

  const playerTarget = (playerId: number) =>
    document.querySelector<HTMLElement>(`[data-arrow-target-kind="player"][data-arrow-target-player-id="${playerId}"]`)!;

  const ARROW_LIFETIME = { deleteInPhase: Phase.FirstMain };
  const arrowTo = (startCardId: number, target: object, startZone: string = ZoneName.TABLE, arrowColor = ArrowColor.RED) =>
    ['createArrow', { startPlayerId: 1, startZone, startCardId, ...target, arrowColor, ...ARROW_LIFETIME }];

  describe('the menu\'s "Draw arrow..." pick', () => {
    it('distinguishes a foreign arrow source from its same-id host without tapping the host', async () => {
      const { game, parent, child } = await sameIdAttachment();
      fireEvent.doubleClick(child);
      openContextMenu(child);
      chooseMenuPath('Draw arrow...');
      fireEvent.click(parent);
      expect(wire(game)).toEqual([arrowTo(10, {
        startPlayerId: 2, targetPlayerId: 1, targetZone: ZoneName.TABLE, targetCardId: 10,
      })]);
    });

    it('draws a red arrow to the next card clicked, on any seat', async () => {
      const { game } = await renderReadyGame();
      openContextMenu(cardEl(OGRE.id, 'battlefield'));
      chooseMenuPath('Draw arrow...');
      act(() => {
        fireEvent.click(cardEl(BEAR.id, 'battlefield'));
      });
      expect(wire(game)).toEqual([arrowTo(10, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 })]);
    });

    it('sends the target card\'s own zone, as the right-button drag does', async () => {
      const { game } = await renderReadyGame(WITH_STACK);
      openContextMenu(cardEl(OGRE.id, 'battlefield'));
      chooseMenuPath('Draw arrow...');
      act(() => {
        fireEvent.click(cardEl(COUNTERSPELL.id, 'stack'));
      });
      expect(wire(game)).toEqual([arrowTo(10, { targetPlayerId: 2, targetZone: ZoneName.STACK, targetCardId: 21 })]);
    });

    it('draws an arrow to a player, omitting the target card fields', async () => {
      const { game } = await renderReadyGame();
      openContextMenu(cardEl(BEAR.id, 'battlefield'));
      chooseMenuPath('Draw arrow...');
      act(() => {
        fireEvent.click(playerTarget(1));
      });
      expect(wire(game)).toEqual([['createArrow', {
        startPlayerId: 2, startZone: ZoneName.TABLE, startCardId: 20, targetPlayerId: 1, arrowColor: ArrowColor.RED, ...ARROW_LIFETIME,
      }]]);
    });

    it('from a hand card plays the card, then draws the arrow from where it landed', async () => {
      const { game } = await renderReadyGame();
      openContextMenu(cardEl(SHOCK.id, 'hand'));
      chooseMenuPath('Draw arrow...');
      await act(async () => {
        fireEvent.click(cardEl(BEAR.id, 'battlefield'));
      });
      await vi.waitFor(() => {
        expect(game.moveCard).toHaveBeenCalled();
        expect(game.createArrow).toHaveBeenCalled();
      });
      expect(wire(game)).toEqual([
        ['moveCard', {
          startPlayerId: 1,
          startZone: ZoneName.HAND,
          cardsToMove: { card: [{ cardId: 30, faceDown: false }] },
          targetPlayerId: 1,
          targetZone: ZoneName.STACK,
          x: -1,
          y: 0,
          isReversed: false,
        }],
        arrowTo(30, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 }, ZoneName.STACK),
      ]);
    });

    it('holds one pick for the whole game: a pick from another seat replaces it', async () => {
      const { game } = await renderReadyGame();
      openContextMenu(cardEl(OGRE.id, 'battlefield'));
      chooseMenuPath('Attach to card...');
      openContextMenu(cardEl(BEAR.id, 'battlefield'));
      chooseMenuPath('Draw arrow...');
      act(() => {
        fireEvent.click(cardEl(WALL.id, 'battlefield'));
      });
      click(cardEl(WALL.id, 'battlefield'));
      expect(wire(game)).toEqual([['createArrow', {
        startPlayerId: 2, startZone: ZoneName.TABLE, startCardId: 20,
        targetPlayerId: 1, targetZone: ZoneName.TABLE, targetCardId: 12, arrowColor: ArrowColor.RED, ...ARROW_LIFETIME,
      }]]);
    });

    it('is cancelled by a card drag', async () => {
      const { game } = await renderReadyGame();
      openContextMenu(cardEl(OGRE.id, 'battlefield'));
      chooseMenuPath('Draw arrow...');
      await pointerDrag(cardEl(WALL.id, 'battlefield'), { x: 50, y: 50 }, { x: 90, y: 90 });
      act(() => {
        fireEvent.click(cardEl(BEAR.id, 'battlefield'));
      });
      expect(game.createArrow).not.toHaveBeenCalled();
    });

    it('targets a card with the source\'s id in another zone instead of cancelling', async () => {
      const ECHO = makeCard({ id: OGRE.id, name: 'Echo' });
      const { game } = await renderReadyGame({ ...SPEC, seats: [{ ...SPEC.seats[0], grave: [ECHO] }, SPEC.seats[1]] });
      openContextMenu(pileEl('Graveyard', 0));
      await act(async () => chooseMenuPath('View graveyard'));
      openContextMenu(cardEl(OGRE.id, 'battlefield'));
      chooseMenuPath('Draw arrow...');
      act(() => {
        fireEvent.click(document.querySelector(`[data-card-zone="${ZoneName.GRAVE}"][data-card-id="${ECHO.id}"]`)!);
      });
      expect(wire(game)).toEqual([arrowTo(10, { targetPlayerId: 1, targetZone: ZoneName.GRAVE, targetCardId: 10 })]);
    });

    it('with playToStack off, plays a hand card onto the battlefield with its printed P/T', async () => {
      vi.mocked(usePreference).mockImplementation(
        ((key: keyof typeof PREFERENCE_DEFAULTS) => (key === 'playToStack' ? false : PREFERENCE_DEFAULTS[key])) as typeof usePreference,
      );
      const { game } = await renderReadyGame();
      openContextMenu(cardEl(SHOCK.id, 'hand'));
      chooseMenuPath('Draw arrow...');
      await act(async () => {
        fireEvent.click(cardEl(BEAR.id, 'battlefield'));
      });
      await vi.waitFor(() => {
        expect(game.moveCard).toHaveBeenCalled();
        expect(game.createArrow).toHaveBeenCalled();
      });
      expect(wire(game)).toEqual([
        ['moveCard', {
          startPlayerId: 1,
          startZone: ZoneName.HAND,
          cardsToMove: { card: [{ cardId: 30, faceDown: false, pt: '2/2' }] },
          targetPlayerId: 1,
          targetZone: ZoneName.TABLE,
          x: -1,
          y: 1,
          isReversed: false,
        }],
        arrowTo(30, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 }),
      ]);
    });

    it('targets a card in an open graveyard view', async () => {
      const DURESS = makeCard({ id: 50, name: 'Duress' });
      const { game } = await renderReadyGame({ ...SPEC, seats: [{ ...SPEC.seats[0], grave: [DURESS] }, SPEC.seats[1]] });
      openContextMenu(pileEl('Graveyard', 0));
      await act(async () => chooseMenuPath('View graveyard'));
      openContextMenu(cardEl(OGRE.id, 'battlefield'));
      chooseMenuPath('Draw arrow...');
      act(() => {
        fireEvent.click(cardEl(DURESS.id));
      });
      expect(wire(game)).toEqual([arrowTo(10, { targetPlayerId: 1, targetZone: ZoneName.GRAVE, targetCardId: 50 })]);
    });

    it('is cancelled by the source card, by empty space and by Escape', async () => {
      const { game } = await renderReadyGame();
      for (const cancel of [
        () => fireEvent.click(cardEl(OGRE.id, 'battlefield')),
        () => fireEvent.click(document.body),
        () => fireEvent.keyDown(window, { key: 'Escape' }),
      ]) {
        openContextMenu(cardEl(OGRE.id, 'battlefield'));
        chooseMenuPath('Draw arrow...');
        act(cancel);
        act(() => {
          fireEvent.click(cardEl(BEAR.id, 'battlefield'));
        });
      }
      expect(wire(game)).toEqual([]);
    });

    it('the shortcut starts the same pick from the first selected card', async () => {
      const { game } = await renderReadyGame();
      selectOgreAndMorph();
      runShortcut('game.drawArrow');
      act(() => {
        fireEvent.click(cardEl(BEAR.id, 'battlefield'));
      });
      expect(wire(game)).toEqual([arrowTo(10, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 })]);
    });
  });

  describe('the menu\'s "Attach to card..." pick', () => {
    const attachTo = (cardId: number, targetCardId: number) =>
      ['attachCard', { startZone: ZoneName.TABLE, cardId, targetPlayerId: 1, targetZone: ZoneName.TABLE, targetCardId }];

    it('attaches every selected card to the next own battlefield card clicked', async () => {
      const { game } = await renderReadyGame();
      selectOgreAndMorph();
      openContextMenu(cardEl(OGRE.id, 'battlefield'));
      chooseMenuPath('Attach to card...');
      click(cardEl(WALL.id, 'battlefield'));
      expect(wire(game)).toEqual([attachTo(10, 12), attachTo(11, 12)]);
    });

    it('the shortcut starts the same pick from the selection', async () => {
      const { game } = await renderReadyGame();
      selectOgreAndMorph();
      runShortcut('game.attachCard');
      click(cardEl(WALL.id, 'battlefield'));
      expect(wire(game)).toEqual([attachTo(10, 12), attachTo(11, 12)]);
    });

    it('is cancelled by clicking its source card or Escape', async () => {
      const { game } = await renderReadyGame();
      openContextMenu(cardEl(WALL.id, 'battlefield'));
      chooseMenuPath('Attach to card...');
      click(cardEl(WALL.id, 'battlefield'));
      click(cardEl(OGRE.id, 'battlefield'));
      openContextMenu(cardEl(WALL.id, 'battlefield'));
      chooseMenuPath('Attach to card...');
      act(() => {
        fireEvent.keyDown(window, { key: 'Escape' });
      });
      click(cardEl(OGRE.id, 'battlefield'));
      expect(wire(game)).toEqual([]);
    });

    it('is not cancelled by a selected source card: a press on the selection starts a group drag', async () => {
      const { game } = await renderReadyGame();
      selectOgreAndMorph();
      runShortcut('game.attachCard');
      click(cardEl(MORPH.id, 'battlefield'));
      click(cardEl(WALL.id, 'battlefield'));
      expect(wire(game)).toEqual([attachTo(10, 12), attachTo(11, 12)]);
    });
  });

  describe('the right-button drag', () => {
    afterEach(() => {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    });

    type Modifiers = { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean };

    function rightDrag(source: HTMLElement, target: Element | null, modifiers: Modifiers = {}) {
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => target });
      act(() => {
        fireEvent.mouseDown(source, { button: 2, clientX: 10, clientY: 10 });
      });
      act(() => {
        fireEvent.mouseMove(window, { clientX: 40, clientY: 40, ...modifiers });
      });
      act(() => {
        fireEvent.mouseUp(window, { button: 2, clientX: 40, clientY: 40, ...modifiers });
      });
    }

    it('draws an arrow to the card under the pointer, coloured by the held modifier', async () => {
      const { game } = await renderReadyGame(WITH_STACK);
      rightDrag(cardEl(OGRE.id, 'battlefield'), cardEl(BEAR.id, 'battlefield'));
      rightDrag(cardEl(OGRE.id, 'battlefield'), cardEl(COUNTERSPELL.id, 'stack'), { ctrlKey: true });
      rightDrag(cardEl(OGRE.id, 'battlefield'), cardEl(BEAR.id, 'battlefield'), { altKey: true });
      rightDrag(cardEl(OGRE.id, 'battlefield'), cardEl(BEAR.id, 'battlefield'), { shiftKey: true });
      expect(wire(game)).toEqual([
        arrowTo(10, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 }),
        arrowTo(10, { targetPlayerId: 2, targetZone: ZoneName.STACK, targetCardId: 21 }, ZoneName.TABLE, ArrowColor.YELLOW),
        arrowTo(10, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 }, ZoneName.TABLE, ArrowColor.BLUE),
        arrowTo(10, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 }, ZoneName.TABLE, ArrowColor.GREEN),
      ]);
    });

    it('draws an arrow to a player, and from an opponent\'s card', async () => {
      const { game } = await renderReadyGame();
      rightDrag(cardEl(OGRE.id, 'battlefield'), playerTarget(2));
      rightDrag(cardEl(BEAR.id, 'battlefield'), cardEl(OGRE.id, 'battlefield'));
      expect(wire(game)).toEqual([
        arrowTo(10, { targetPlayerId: 2 }),
        ['createArrow', {
          startPlayerId: 2, startZone: ZoneName.TABLE, startCardId: 20,
          targetPlayerId: 1, targetZone: ZoneName.TABLE, targetCardId: 10, arrowColor: ArrowColor.RED, ...ARROW_LIFETIME,
        }],
      ]);
    });

    it('plays a hand card dragged out of the hand, then draws the arrow from where it landed', async () => {
      const { game } = await renderReadyGame();
      rightDrag(cardEl(SHOCK.id, 'hand'), cardEl(BEAR.id, 'battlefield'));
      await vi.waitFor(() => {
        expect(game.moveCard).toHaveBeenCalled();
        expect(game.createArrow).toHaveBeenCalled();
      });
      expect(wire(game)).toEqual([
        ['moveCard', expect.objectContaining({ startZone: ZoneName.HAND, targetZone: ZoneName.STACK })],
        arrowTo(30, { targetPlayerId: 2, targetZone: ZoneName.TABLE, targetCardId: 20 }, ZoneName.STACK),
      ]);
    });

    it('sends nothing for a drop on the source card or on nothing', async () => {
      const { game } = await renderReadyGame();
      rightDrag(cardEl(OGRE.id, 'battlefield'), cardEl(OGRE.id, 'battlefield'));
      rightDrag(cardEl(OGRE.id, 'battlefield'), document.body);
      expect(wire(game)).toEqual([]);
    });
  });
});

describe('local hand sorting', () => {
  it.each([
    ['Name', [31, 32, 33, 30]],
    ['Type', [33, 30, 32, 31]],
    ['Mana Value', [33, 30, 31, 32]],
  ] as const)('renders the %s sort without sending a game command', async (label, expectedOrder) => {
    const alpha = makeCard({ id: 31, name: 'Alpha' });
    const beta = makeCard({ id: 32, name: 'Beta' });
    // Shock and Gamma have no type or mana value. Both sorts break that tie by name.
    const gamma = makeCard({ id: 33, name: 'Gamma' });
    const { game, store } = renderGame({
      ...SPEC,
      seats: [{ ...SPEC.seats[0], hand: [SHOCK, beta, gamma, alpha] }, SPEC.seats[1]],
    });
    const renderedOrder = () => Array.from(document.querySelectorAll('[data-card][data-zone="hand"]'))
      .map((el) => Number(el.getAttribute('data-card-id')));
    expect(renderedOrder()).toEqual([30, 32, 33, 31]);
    await act(async () => {});
    act(() => {
      fireEvent.click(screen.getByTitle(/^Hand .*4 cards$/));
    });
    chooseMenuPath('Sort hand by...', label);
    await act(async () => {});
    await vi.waitFor(() => expect(renderedOrder()).toEqual(expectedOrder));
    expect(store.getState().games.games[1].players[1].zones.hand.order).toEqual(expectedOrder);
    expect(wire(game)).toEqual([]);
  });
});
