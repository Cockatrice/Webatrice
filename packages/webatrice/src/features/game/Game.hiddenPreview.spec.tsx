import { create } from '@bufbuild/protobuf';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { games } from '@cockatrice/datatrice';
import { makeCard } from '@cockatrice/datatrice/testing';
import { ZoneName } from '@cockatrice/sockatrice';
import {
  Event_FlipCardSchema, Event_RevealCardsSchema, ServerInfo_PlayerPropertiesSchema, type ServerInfo_Card,
} from '@cockatrice/sockatrice/generated';

import { createMockWebClient } from '../../__test-utils__';
import { lookupCard, lookupCards } from '../../services/cards/catalog/lookup';
import { renderGameView } from './__test-utils__/renderGameView';
import { buildSeatGameState, cardEl, type SeatGameSpec } from './__test-utils__/seatFixtures';
import Game from './Game';

vi.mock('../../hooks/useSettings');

vi.mock('../../services/cards/catalog/lookup', () => {
  const unknown = (name: string) => ({ found: false, source: 'unknown', name, printings: [] });
  return {
    lookupCard: vi.fn(async (name: string) => unknown(name)),
    lookupCards: vi.fn(async (inputs: Array<string | { name: string }>) =>
      new Map(inputs.map((i) => (typeof i === 'string' ? i : i.name)).map((name) => [name, unknown(name)]))),
    lookupCardsCached: vi.fn(async (names: string[]) => new Map(names.map((n) => [n, unknown(n)]))),
    fetchAllPrintings: vi.fn(async () => []),
  };
});

type Zone = 'battlefield' | 'hand' | 'stack';
const WIRE: Record<Zone, string> = { battlefield: ZoneName.TABLE, hand: ZoneName.HAND, stack: ZoneName.STACK };
const OGRE = makeCard({ id: 10, name: 'Gray Ogre', providerId: 'ogre-id' });
const OGRE_COPY = makeCard({ id: 11, name: 'Gray Ogre', providerId: 'ogre-id', x: 3 });
const BEARS = makeCard({ id: 12, name: 'Grizzly Bears', providerId: 'bears-id', x: 6 });
const FOREST = makeCard({ id: 20, name: 'Forest', providerId: 'forest-id' });
const OPT = makeCard({ id: 30, name: 'Opt', providerId: 'opt-id' });
const CARDS: Record<Zone, ServerInfo_Card> = { battlefield: OGRE, hand: FOREST, stack: OPT };

const spec = (): SeatGameSpec => ({
  localPlayerId: 1,
  activePlayerId: 1,
  seats: [{ playerId: 1, table: [OGRE, OGRE_COPY, BEARS], hand: [FOREST], stack: [OPT] }, { playerId: 2 }, { playerId: 3 }],
});

const pane = () => screen.getByTestId('card-preview-pane');
const empty = () => within(pane()).queryByText('Hover a card to preview it here');
const zoom = () => screen.queryByTestId('big-card-preview');
const shows = (text: string) => waitFor(() => expect(pane()).toHaveTextContent(text));
const face = (el: HTMLElement) => el.querySelector('.seat-card')!;
const chip = () => within(screen.getByTestId('turn-bar')).getByRole('button', { name: /Opt/ });
const requested = () => vi.mocked(globalThis.fetch).mock.calls.map(([url]) => String(url));

async function openGame(seats = spec()) {
  const { store, unmount } = await renderGameView(<Game />, {
    preloadedState: buildSeatGameState(seats), webClient: createMockWebClient(),
  });
  const change = (zone: Zone, fields: object, cardId = CARDS[zone].id) => act(async () => {
    store.dispatch(games.Actions.cardFieldsUpdated({ gameId: 1, playerId: 1, zoneName: WIRE[zone], cardId, fields }));
  });
  const replace = (next: SeatGameSpec, edit?: (game: ReturnType<typeof store.getState>['games']['games'][number]) => void) =>
    act(async () => {
      const game = buildSeatGameState(next).games.games[1];
      edit?.(game as never);
      store.dispatch(games.Actions.gamePlayersReplaced({ gameId: 1, players: game.players, order: game.seatOrder }));
    });
  const concede = (playerId: number, conceded: boolean) => act(async () => {
    store.dispatch(games.Actions.playerPropertiesChanged({
      gameId: 1, playerId, properties: create(ServerInfo_PlayerPropertiesSchema, { playerId, conceded }),
    }));
  });
  return { store, unmount, change, replace, concede };
}

describe('a hidden or departed card is never previewed again from what was remembered', () => {
  beforeEach(() => {
    window.localStorage.setItem('webatrice.cardPreviewMode', 'both');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const { pathname, searchParams } = new URL(String(url));
      const id = searchParams.get('exact') ?? pathname.split('/').at(-1)!;
      const related = id === 'ogre-id' ? [{ id: 'token-id', name: 'Ogre Token', component: 'token' }] : [];
      const name = [OGRE, BEARS, FOREST, OPT].find((card) => card.providerId === id)?.name ?? id;
      return new Response(JSON.stringify({ id, name, oracle_text: `Text of ${id}`, all_parts: related }));
    });
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  describe.each(['hand', 'stack', 'battlefield'] as const)('%s', (zone) => {
    const { id, name, providerId } = CARDS[zone];
    const el = () => cardEl(id, zone);
    const gestures: Record<string, () => void> = {
      hover: () => {
        fireEvent.mouseLeave(face(el()));
        fireEvent.mouseEnter(face(el()));
      },
      focus: () => {
        el().blur();
        el().focus();
      },
      z: () => {
        el().focus();
        fireEvent.keyDown(el(), { key: 'z' });
      },
      'middle button': () => {
        fireEvent.mouseDown(face(el()), { button: 1 });
      },
    };

    it.each(Object.keys(gestures))('shows and requests nothing on %s while hidden, still watched or not', async (gesture) => {
      for (const hidden of [{ faceDown: true }, { name: '' }]) {
        for (const watched of [true, false]) {
          const game = await openGame();
          if (watched) {
            await act(async () => void fireEvent.mouseEnter(face(el())));
            await shows(name);
          }
          await game.change(zone, hidden);
          vi.mocked(globalThis.fetch).mockClear();
          await act(async () => gestures[gesture]());
          const why = `${JSON.stringify(hidden)} watched: ${watched}`;
          expect.soft(pane(), why).not.toHaveTextContent(name);
          expect.soft(pane().querySelectorAll('img[src*="scryfall"]').length, why).toBe(0);
          expect.soft(zoom(), why).toBeNull();
          expect.soft(requested().filter((url) => url.includes(providerId)), why).toEqual([]);
          game.unmount();
        }
      }
    });

    it('shows what the card is now when it is turned up under the pointer or focus', async () => {
      const game = await openGame();
      await act(async () => el().focus());
      await game.change(zone, { faceDown: true });
      await act(async () => gestures.focus());
      expect(pane()).not.toHaveTextContent(name);
      await game.change(zone, { faceDown: false, name: 'Hill Giant', providerId: 'giant-id' });
      await shows('Text of giant-id');
      expect(pane()).not.toHaveTextContent(name);
    });
  });

  it('opens nothing from the turn bar while the spell is hidden, and the spell it is now afterwards', async () => {
    const { change } = await openGame();
    await change('stack', { faceDown: true });
    await act(async () => void fireEvent.mouseEnter(chip()));
    await act(async () => void fireEvent.click(chip()));
    expect(empty()).toBeInTheDocument();
    expect(requested().filter((url) => url.includes('opt-id'))).toEqual([]);
    await change('stack', { faceDown: false });
    await act(async () => void fireEvent.click(chip()));
    await shows('Text of opt-id');
  });

  it('forgets a card turned face down after the pointer has left it', async () => {
    const { change } = await openGame();
    await act(async () => void fireEvent.mouseEnter(face(cardEl(OGRE.id))));
    await act(async () => void fireEvent.mouseLeave(face(cardEl(OGRE.id))));
    await shows('Text of ogre-id');
    await change('battlefield', { faceDown: true });
    await change('battlefield', { faceDown: false });
    expect(empty()).toBeInTheDocument();
  });

  it('forgets a spell turned face down after focus has left its turn bar button', async () => {
    const { change } = await openGame();
    await act(async () => chip().focus());
    await act(async () => within(pane()).getByRole('group').focus());
    await shows('Text of opt-id');
    await change('stack', { faceDown: true });
    await change('stack', { faceDown: false });
    expect(empty()).toBeInTheDocument();
  });

  it('peeking at a hidden card writes to the log and leaves the preview hidden', async () => {
    const { store, change } = await openGame();
    await act(async () => void fireEvent.mouseEnter(face(cardEl(OGRE.id))));
    await change('battlefield', { faceDown: true });
    await act(async () => {
      store.dispatch(games.Actions.cardsRevealed({
        gameId: 1, playerId: 1,
        data: create(Event_RevealCardsSchema, { zoneName: ZoneName.TABLE, cards: [makeCard({ ...OGRE, faceDown: true })] }),
      }));
    });
    expect(empty()).toBeInTheDocument();
  });

  it('keeps an open preview\'s power, toughness and note up to date', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async () => new Response('{}', { status: 404 }));
    const { change } = await openGame();
    await act(async () => void fireEvent.mouseEnter(face(cardEl(OGRE.id))));
    await change('battlefield', { pt: '4/4', annotation: 'Goaded' });
    await waitFor(() => expect(pane()).toHaveTextContent('Goaded'));
    await waitFor(() => expect(pane()).toHaveTextContent('4/4'));
  });

  describe('seats', () => {
    const AURA = makeCard({
      id: 40, name: 'Pacifism', providerId: 'pacifism-id', attachPlayerId: 3, attachZone: ZoneName.TABLE, attachCardId: 50,
    });
    const table = (): SeatGameSpec => ({
      ...spec(),
      seats: [{ playerId: 1 }, { playerId: 2, table: [AURA] }, { playerId: 3, table: [makeCard({ id: 50, name: 'Hill Giant' })] }],
    });
    const aura = () => document.querySelector<HTMLElement>('[data-card-owner="2"][data-card-id="40"]')!;
    const open = async () => {
      const game = await openGame(table());
      expect(aura().closest('[data-battlefield-owner]')).toHaveAttribute('data-battlefield-owner', '3');
      await act(async () => void fireEvent.mouseEnter(face(aura())));
      await shows('pacifism-id');
      return game;
    };

    it.each([
      ['its owner', 2], ['the player it is attached to', 3],
    ])('drops an attached card for good when %s concedes', async (_who, id) => {
      const { concede } = await open();
      await concede(id, true);
      expect(empty()).toBeInTheDocument();
      await concede(id, false);
      expect(empty()).toBeInTheDocument();
    });

    it.each([
      ['its owner has no seat', (game: { seatOrder: number[] }) => {
        game.seatOrder = [1, 3];
      }],
      ['the player it is attached to has no seat', (game: { seatOrder: number[] }) => {
        game.seatOrder = [1, 2];
      }],
      ['the player it is attached to has left', (game: { players: Record<number, unknown> }) => {
        delete game.players[3];
      }],
      ['the player it is attached to now watches', (game: { players: Record<number, { properties: { spectator: boolean } }> }) => {
        game.players[3].properties.spectator = true;
      }],
      ['its zone no longer lists it', (game: { players: Record<number, { zones: Record<string, { order: number[] }> }> }) => {
        game.players[2].zones[ZoneName.TABLE].order = [];
      }],
    ])('drops an attached card for good when a resync says %s', async (_why, edit) => {
      const { replace } = await open();
      await replace(table(), edit as never);
      expect(empty()).toBeInTheDocument();
      await replace(table());
      expect(empty()).toBeInTheDocument();
    });
  });

  describe('related cards', () => {
    const link = () => within(pane()).getByRole('button', { name: /Ogre Token/ });

    it('go with the copy they were opened from, even if an identical copy is shown next', async () => {
      const { change } = await openGame();
      await act(async () => void fireEvent.mouseEnter(face(cardEl(OGRE.id))));
      await act(async () => cardEl(OGRE_COPY.id).focus());
      await shows('Text of ogre-id');
      await act(async () => void fireEvent.click(link()));
      await shows('Text of token-id');
      await change('battlefield', { faceDown: true }, OGRE_COPY.id);
      await shows('Text of ogre-id');
      expect(pane()).not.toHaveTextContent('Back to');
      expect(pane()).not.toHaveTextContent('token-id');
    });

    it('go when the card gets another name on the same printing', async () => {
      const { change } = await openGame();
      await act(async () => void fireEvent.mouseEnter(face(cardEl(OGRE.id))));
      await shows('Text of ogre-id');
      await act(async () => void fireEvent.click(link()));
      await shows('Back to Gray Ogre');
      await change('battlefield', { name: 'Night Ogre' });
      expect(pane()).not.toHaveTextContent('Back to');
      expect(pane()).not.toHaveTextContent('token-id');
    });
  });

  describe('a card opened by itself', () => {
    const relate = () => {
      const found = (name: string) => ({
        found: true as const, source: 'dexie' as const, name, printings: [],
        related: name === 'Gray Ogre' ? [{ name: 'Ogre Token', origin: 'related' as const }] : undefined,
      });
      vi.mocked(lookupCard).mockImplementation(async (name) => found(name));
      vi.mocked(lookupCards).mockImplementation(async (inputs) =>
        new Map(inputs.map((i) => (typeof i === 'string' ? i : i.name)).map((name) => [name, found(name)])));
    };

    it('stays after the pointer leaves the turn bar and the spell resolves, until another card is previewed', async () => {
      const { store } = await openGame();
      const user = userEvent.setup();
      await user.hover(chip());
      await user.click(chip());
      await shows('Text of opt-id');
      await user.hover(screen.getByRole('log'));
      await shows('Text of opt-id');
      await act(async () => {
        store.dispatch(games.Actions.cardRemovedFromZone({ gameId: 1, playerId: 1, zoneName: ZoneName.STACK, cardId: OPT.id }));
      });
      await shows('Text of opt-id');
      await user.hover(face(cardEl(BEARS.id)));
      await shows('Text of bears-id');
      expect(pane()).not.toHaveTextContent('opt-id');
    });

    it('gives way to the card F6 reaches after a click on nothing took the focus away', async () => {
      await openGame();
      const user = userEvent.setup();
      await user.click(chip());
      await user.unhover(chip());
      await shows('Text of opt-id');
      await act(async () => (document.activeElement as HTMLElement).blur());
      expect(document.body).toHaveFocus();
      for (let i = 0; i < 20 && !document.activeElement?.closest('[data-card-id]'); i++) {
        await act(async () => (document.activeElement as HTMLElement).blur());
        await user.keyboard('{F6}');
      }
      const reached = document.activeElement!.closest<HTMLElement>('[data-card-id]')!;
      expect(reached).not.toBeNull();
      await shows({ 10: 'Text of ogre-id', 20: 'Text of forest-id', 30: 'Text of opt-id' }[reached.dataset.cardId!]!);
      expect(reached.dataset.cardId).not.toBe('30');
    });

    it.each([[false], [true]])('stays when its menu gives focus back and focus then leaves the card (older hover: %s)', async (older) => {
      relate();
      await openGame();
      const user = userEvent.setup();
      if (older) {
        await user.hover(face(cardEl(BEARS.id)));
      }
      await act(async () => cardEl(OGRE.id).focus());
      await shows('Text of ogre-id');
      await user.keyboard('{Shift>}{F10}{/Shift}');
      await act(async () => (await screen.findByRole('menuitem', { name: /View related cards/ })).focus());
      await user.keyboard('{ArrowRight}');
      await act(async () => (await screen.findByRole('menuitem', { name: 'Ogre Token' })).focus());
      await user.keyboard('{Enter}');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(cardEl(OGRE.id)).toHaveFocus();
      await shows('Text of Ogre');
      expect(pane()).not.toHaveTextContent('Text of ogre-id');
      await act(async () => within(pane()).getByRole('group').focus());
      await shows('Text of Ogre');
      expect(pane()).not.toHaveTextContent('Text of ogre-id');
      // Going back to a card on purpose previews it.
      await act(async () => cardEl(OGRE.id).focus());
      await shows('Text of ogre-id');
      expect(pane()).not.toHaveTextContent('Back to');
    });
  });

  it('turns a card over from a server event', async () => {
    const { store } = await openGame();
    await act(async () => cardEl(OGRE.id).focus());
    await act(async () => {
      store.dispatch(games.Actions.cardFlipped({
        gameId: 1, playerId: 1, data: create(Event_FlipCardSchema, { zoneName: ZoneName.TABLE, cardId: OGRE.id, faceDown: true }),
      }));
    });
    expect(empty()).toBeInTheDocument();
  });
});
