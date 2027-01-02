import { create } from '@bufbuild/protobuf';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { games } from '@cockatrice/datatrice';
import { makeCard } from '@cockatrice/datatrice/testing';
import { ZoneName } from '@cockatrice/sockatrice';
import { Event_FlipCardSchema, ServerInfo_PlayerPropertiesSchema, type ServerInfo_Card } from '@cockatrice/sockatrice/generated';

import { createMockWebClient } from '../../__test-utils__';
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
const FOREST = makeCard({ id: 20, name: 'Forest', providerId: 'forest-id' });
const OPT = makeCard({ id: 30, name: 'Opt', providerId: 'opt-id' });
const CARDS: Record<Zone, ServerInfo_Card> = { battlefield: OGRE, hand: FOREST, stack: OPT };
const BEARS = makeCard({ id: 11, name: 'Grizzly Bears', providerId: 'bears-id', x: 3 });

const spec = (table = [OGRE, BEARS]): SeatGameSpec => ({
  localPlayerId: 1,
  activePlayerId: 1,
  seats: [
    { playerId: 1, table, hand: [FOREST], stack: [OPT] },
    { playerId: 2, table: [makeCard({ id: 10, name: 'Hill Giant', providerId: 'giant-id' })] },
  ],
});

const pane = () => screen.getByTestId('card-preview-pane');
const shows = (text: string) => waitFor(() => expect(pane()).toHaveTextContent(text));
const empty = () => within(pane()).queryByText('Hover a card to preview it here');
const face = (zone: Zone, id: number) => cardEl(id, zone).querySelector('.seat-card')!;
const hover = (zone: Zone, id: number) => fireEvent.mouseEnter(face(zone, id));
const focus = (zone: Zone, id: number) => act(() => cardEl(id, zone).focus());

async function openGame(seats = spec()) {
  const { store, unmount } = await renderGameView(<Game />, {
    preloadedState: buildSeatGameState(seats), webClient: createMockWebClient(),
  });
  const at = { gameId: 1, playerId: 1 };
  const flip = (data: { cardId: number; faceDown: boolean; cardName?: string; cardProviderId?: string }, playerId = 1) =>
    act(async () => {
      store.dispatch(games.Actions.cardFlipped({
        gameId: 1, playerId, data: create(Event_FlipCardSchema, { zoneName: ZoneName.TABLE, ...data }),
      }));
    });
  const replace = (next: SeatGameSpec) => act(async () => {
    const { players, seatOrder } = buildSeatGameState(next).games.games[1];
    store.dispatch(games.Actions.gamePlayersReplaced({ gameId: 1, players, order: seatOrder }));
  });
  const remove = (zone: Zone) => act(async () => {
    store.dispatch(games.Actions.cardRemovedFromZone({ ...at, zoneName: WIRE[zone], cardId: CARDS[zone].id }));
  });
  const bury = (zone: Zone) => act(async () => {
    store.dispatch(games.Actions.cardMovedBetweenZones({
      gameId: 1, fromPlayerId: 1, fromZone: WIRE[zone], fromCardId: CARDS[zone].id,
      toPlayerId: 1, toZone: ZoneName.GRAVE, card: CARDS[zone],
    }));
  });
  return { store, unmount, flip, replace, remove, bury };
}

describe('Card info follows the card it was taken from', () => {
  beforeEach(() => {
    window.localStorage.setItem('webatrice.cardPreviewMode', 'text');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const id = new URL(String(url)).pathname.split('/').at(-1)!;
      const card = [OGRE, BEARS, FOREST, OPT].find((known) => known.providerId === id);
      const related = id === 'ogre-id' ? [{ id: 'token-id', name: 'Ogre Token', component: 'token' }] : [];
      return new Response(JSON.stringify({ id, name: card?.name ?? id, oracle_text: `Text of ${id}`, all_parts: related }));
    });
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  for (const [how, show] of [['hovered', hover], ['focused', focus]] as const) {
    it.each(['battlefield', 'hand', 'stack'] as const)(`drops a ${how} %s card that is removed or changes zone`, async (zone) => {
      for (const leave of ['remove', 'bury'] as const) {
        const game = await openGame();
        await act(async () => show(zone, CARDS[zone].id));
        expect(pane()).toHaveTextContent(CARDS[zone].name);
        await game[leave](zone);
        // Focus moves on to another card, which is then previewed.
        expect.soft(pane(), leave).not.toHaveTextContent(CARDS[zone].name);
        expect.soft(how === 'focused' || empty() != null, leave).toBe(true);
        game.unmount();
      }
    });

    it(`hides a ${how} card while it is face down and shows what it is when it is turned up`, async () => {
      const { flip } = await openGame();
      await act(async () => show('battlefield', OGRE.id));
      await act(async () => fireEvent.mouseLeave(face('battlefield', OGRE.id)));
      expect(pane()).toHaveTextContent('Gray Ogre');
      await flip({ cardId: OGRE.id, faceDown: true });
      expect(pane()).not.toHaveTextContent('Ogre');
      await flip({ cardId: OGRE.id, faceDown: false, cardName: 'Grizzly Bears', cardProviderId: 'bears-id' });
      await shows('Text of bears-id');
      expect(pane()).not.toHaveTextContent('Ogre');
    });

    it(`updates a ${how} card that becomes another card or printing`, async () => {
      const { replace } = await openGame();
      await act(async () => show('battlefield', OGRE.id));
      await replace(spec([makeCard({ ...OGRE, providerId: 'ogre-alt' }), BEARS]));
      await shows('Text of ogre-alt');
      await replace(spec([makeCard({ ...OGRE, name: 'Grizzly Bears', providerId: 'bears-id' }), BEARS]));
      await shows('Text of bears-id');
      expect(pane()).not.toHaveTextContent('Ogre');
    });
  }

  it('keeps the card through a resync, a tap and changes to other cards', async () => {
    const { flip, replace } = await openGame();
    await act(async () => hover('battlefield', OGRE.id));
    await replace(spec([makeCard({ ...OGRE, tapped: true, x: 6 }), BEARS]));
    await flip({ cardId: BEARS.id, faceDown: true });
    await flip({ cardId: 10, faceDown: true }, 2);
    await shows('Text of ogre-id');
  });

  it('does not bring back a card that left when another resync returns it', async () => {
    const { replace } = await openGame();
    await act(async () => hover('battlefield', OGRE.id));
    await replace(spec([BEARS]));
    expect(empty()).toBeInTheDocument();
    await replace(spec());
    expect(empty()).toBeInTheDocument();
  });

  it('drops a card whose player concedes', async () => {
    const { store } = await openGame();
    await act(async () => fireEvent.mouseEnter(document.querySelector('[data-card-owner="2"] .seat-card')!));
    expect(pane()).toHaveTextContent('giant-id');
    await act(async () => {
      store.dispatch(games.Actions.playerPropertiesChanged({
        gameId: 1, playerId: 2, properties: create(ServerInfo_PlayerPropertiesSchema, { playerId: 2, conceded: true }),
      }));
    });
    expect(empty()).toBeInTheDocument();
  });

  it.each(['hover', 'focus'])('follows the owner of an attached card on %s, not the seat showing it', async (how) => {
    const aura = (over = {}) => makeCard({
      id: 40, name: 'Pacifism', providerId: 'pacifism-id', attachPlayerId: 1, attachZone: ZoneName.TABLE, attachCardId: 10, ...over,
    });
    const attached = (card: ServerInfo_Card, own: ServerInfo_Card[] = []) => ({
      ...spec([OGRE, ...own]), seats: [{ playerId: 1, table: [OGRE, ...own] }, { playerId: 2, table: [card] }],
    });
    // The seat's own card 40 is another card.
    const own = [makeCard({ id: 40, name: 'Forest', x: 6 })];
    const { replace } = await openGame(attached(aura(), own));
    const shown = document.querySelector<HTMLElement>('[data-battlefield-owner="1"] [data-card-owner="2"][data-card-id="40"]')!;
    await act(async () => (how === 'hover' ? fireEvent.mouseEnter(shown.querySelector('.seat-card')!) : shown.focus()));
    expect(pane()).toHaveTextContent('pacifism-id');
    await replace(attached(aura()));
    expect(pane()).toHaveTextContent('pacifism-id');
    await replace(attached(aura({ faceDown: true }), own));
    expect(empty()).toBeInTheDocument();
  });

  it('closes the zoom of a card that is turned face down, or leaves, while it is held open', async () => {
    const game = await openGame();
    const zoom = () => screen.queryByTestId('big-card-preview');
    for (const open of [
      () => fireEvent.mouseDown(face('battlefield', OGRE.id), { button: 1 }),
      () => {
        cardEl(OGRE.id, 'battlefield').focus();
        fireEvent.keyDown(cardEl(OGRE.id, 'battlefield'), { key: 'z' });
      },
    ]) {
      await act(async () => void open());
      expect(zoom()).toHaveTextContent('Gray Ogre');
      await game.flip({ cardId: OGRE.id, faceDown: true });
      expect(zoom()).toBeNull();
      await game.flip({ cardId: OGRE.id, faceDown: false });
      expect(zoom()).toHaveTextContent('Gray Ogre');
      await game.remove('battlefield');
      expect(zoom()).toBeNull();
      await game.replace(spec());
      expect(zoom()).toBeNull();
    }
  });

  it('takes away a related card and Back with the card they came from, but keeps one opened by itself', async () => {
    const { flip, bury } = await openGame();
    await act(async () => hover('battlefield', OGRE.id));
    await act(async () => fireEvent.click(within(pane()).getByRole('button', { name: /Ogre Token/ })));
    expect(pane()).toHaveTextContent('Back to Gray Ogre');
    await flip({ cardId: OGRE.id, faceDown: true });
    expect(empty()).toBeInTheDocument();
    await flip({ cardId: OGRE.id, faceDown: false });
    await shows('Text of ogre-id');
    expect(pane()).not.toHaveTextContent('Back to');

    const spell = within(screen.getByTestId('turn-bar')).getByRole('button', { name: /Opt/ });
    await act(async () => fireEvent.mouseEnter(spell));
    await act(async () => fireEvent.click(spell));
    expect(pane()).toHaveTextContent('Back to Opt');
    await bury('stack');
    await shows('Text of opt-id');
    expect(pane()).not.toHaveTextContent('Back to');
  });
});
