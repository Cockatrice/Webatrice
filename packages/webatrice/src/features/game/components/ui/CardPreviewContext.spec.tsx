import { act, fireEvent, render, screen } from '@testing-library/react';

import { BigCardPreview } from './BigCardPreview/BigCardPreview';
import {
  CardPreviewProvider,
  createCardPreviewStore,
  useBigPreviewCard,
  useCardInfoRequest,
  useCardPreview,
  useCardPreviewActions,
  type BoardCardFace,
  type CardPreviewStore,
} from './CardPreviewContext';

const BOLT = { name: 'Lightning Bolt', scryfallId: 'bolt-id' };
const OGRE = { name: 'Gray Ogre', pt: '2/2' };

describe('createCardPreviewStore', () => {
  it('shows the focused card over the hovered one and falls back when focus clears', () => {
    const store = createCardPreviewStore();
    store.setHoveredCard(BOLT);
    expect(store.getPreviewCard()).toBe(BOLT);

    store.setFocusedCard(OGRE);
    expect(store.getPreviewCard()).toBe(OGRE);

    store.setHoveredCard(null);
    expect(store.getPreviewCard()).toBe(OGRE);

    store.setFocusedCard(null);
    store.setHoveredCard(BOLT);
    expect(store.getPreviewCard()).toBe(BOLT);
  });

  it('notifies subscribers only when a card actually changes', () => {
    const store = createCardPreviewStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.setHoveredCard(BOLT);
    store.setHoveredCard(BOLT);
    store.closeBigPreview();
    expect(listener).toHaveBeenCalledTimes(1);

    store.openBigPreview(OGRE);
    expect(store.getBigPreviewCard()).toBe(OGRE);
    store.closeBigPreview();
    expect(store.getBigPreviewCard()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    store.setHoveredCard(null);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('keeps the hovered card for the pane when the pointer leaves, but drops its zoom anchor', () => {
    const store = createCardPreviewStore();
    const anchor = { left: 10, top: 20, right: 82, bottom: 122 };
    store.setHoveredCard(BOLT, anchor);
    expect(store.getHoverZoom()).toEqual({ card: BOLT, anchor });

    store.endHover();
    expect(store.getHoverZoom()).toBeNull();
    expect(store.getPreviewCard()).toBe(BOLT);

    store.setHoveredCard(OGRE);
    expect(store.getHoverZoom()).toBeNull();
  });

  it('remembers where a zoom was opened from until it closes', () => {
    const store = createCardPreviewStore();
    const anchor = { left: 10, top: 20, right: 82, bottom: 122 };
    store.openBigPreview(BOLT, anchor);
    expect(store.getBigPreviewAnchor()).toBe(anchor);
    store.closeBigPreview();
    expect(store.getBigPreviewAnchor()).toBeNull();
    store.openBigPreview(OGRE);
    expect(store.getBigPreviewAnchor()).toBeNull();
  });

  it('publishes each showCardInfo call as a new request', () => {
    const store = createCardPreviewStore();
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.getCardInfoRequest()).toBeNull();

    store.showCardInfo(BOLT);
    const first = store.getCardInfoRequest();
    expect(first?.card).toBe(BOLT);

    store.showCardInfo(BOLT);
    expect(store.getCardInfoRequest()).not.toBe(first);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('hands each card-info request to the pane once, so a remount does not replay it', () => {
    const store = createCardPreviewStore();
    const onRequest = vi.fn();
    function Pane() {
      useCardInfoRequest(onRequest);
      return null;
    }
    const mount = () => render(<CardPreviewProvider store={store}><Pane /></CardPreviewProvider>);

    const first = mount();
    act(() => store.showCardInfo(BOLT));
    expect(onRequest).toHaveBeenCalledWith(BOLT);
    expect(store.getCardInfoRequest()).toBeNull();
    first.unmount();

    mount();
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  describe('cards on the board', () => {
    const SOURCE = '1-table-10';
    const ogre = { ...OGRE, scryfallId: 'ogre-id', source: SOURCE };
    const OGRE_FACE = { name: ogre.name, scryfallId: 'ogre-id' };
    const anchor = { left: 10, top: 20, right: 82, bottom: 122 };

    function board() {
      const faces = new Map<string, BoardCardFace>([[SOURCE, OGRE_FACE]]);
      const store = createCardPreviewStore((source) => faces.get(source));
      const become = (face: BoardCardFace, source = SOURCE) => {
        faces.set(source, face);
        store.refreshBoardCards();
      };
      return { store, faces, become };
    }

    it('hides the hovered card and its zoom, and shows what it is once it is turned up under the pointer', () => {
      const { store, become } = board();
      store.setHoveredCard(ogre, anchor);
      store.openBigPreview(BOLT);
      become(null);
      expect([store.getPreviewCard(), store.getHoverZoom(), store.getBigPreviewCard()]).toEqual([null, null, BOLT]);
      become({ name: 'Bears', scryfallId: 'bears-id' });
      const bears = { name: 'Bears', scryfallId: 'bears-id', source: SOURCE };
      expect([store.getPreviewCard(), store.getHoverZoom()]).toEqual([bears, { card: bears, anchor }]);
    });

    it('believes the game, not the name it is given, however a hidden card is previewed', () => {
      const { store, become } = board();
      become(null);
      const pick = store.getPreviewPick();
      store.setHoveredCard(ogre, anchor);
      store.setFocusedCard(ogre);
      store.openBigPreview(ogre);
      store.showCardInfo(ogre);
      expect([store.getPreviewCard(), store.getHoverZoom(), store.getBigPreviewCard(), store.getCardInfoRequest()])
        .toEqual([null, null, null, null]);
      expect(store.getPreviewPick()).toBe(pick);
      become({ name: 'Bears' });
      expect([store.getPreviewCard()?.name, store.getHoverZoom()?.card.name, store.getBigPreviewCard()?.name])
        .toEqual(['Bears', 'Bears', 'Bears']);
    });

    it('forgets a hidden card once the pointer has left it, but keeps a visible one', () => {
      const { store, become } = board();
      store.setHoveredCard(ogre, anchor);
      store.endHover();
      expect(store.getPreviewCard()).toBe(ogre);
      become(null);
      become(OGRE_FACE);
      expect(store.getPreviewCard()).toBeNull();
      store.setHoveredCard(ogre, anchor);
      become(null);
      store.endHover();
      become(OGRE_FACE);
      expect(store.getPreviewCard()).toBeNull();
      expect(store.getBoardSources()).toEqual([]);
    });

    it('falls back to the hovered card when the focused one is hidden', () => {
      const { store, become } = board();
      store.setHoveredCard(BOLT);
      store.setFocusedCard(ogre);
      become(null);
      expect(store.getPreviewCard()).toBe(BOLT);
      become(OGRE_FACE);
      expect(store.getPreviewCard()).toEqual({ ...OGRE_FACE, source: SOURCE });
    });

    it('forgets a card once it has left, and one that had already left', () => {
      const { store, become, faces } = board();
      store.setHoveredCard(ogre, anchor);
      become(undefined);
      expect([store.getPreviewCard(), store.getHoverZoom(), store.getBoardSources()]).toEqual([null, null, []]);
      become(OGRE_FACE);
      expect(store.getPreviewCard()).toBeNull();
      faces.delete(SOURCE);
      store.setFocusedCard(ogre);
      become(OGRE_FACE);
      expect(store.getPreviewCard()).toBeNull();
    });

    it('answers a card-info request with the card as it is when Card info opens', () => {
      const { store, become } = board();
      const ask = () => {
        store.showCardInfo(ogre);
        return store.getCardInfoRequest()!;
      };
      const first = ask();
      become(null);
      expect(store.consumeCardInfoRequest(first)).toBeNull();
      become(OGRE_FACE);
      const second = ask();
      become({ name: 'Bears' });
      expect(store.consumeCardInfoRequest(second)).toEqual({ name: 'Bears', source: SOURCE });
    });

    it('updates power, toughness and notes, and stays quiet when nothing shown changes', () => {
      const { store, become } = board();
      // The board fills in the printed power and toughness, which the game doesn't send.
      store.setHoveredCard({ ...ogre, imageUri: 'art' });
      const listener = vi.fn();
      store.subscribe(listener);
      become({ ...OGRE_FACE });
      expect(listener).not.toHaveBeenCalled();
      expect(store.getPreviewCard()).toMatchObject({ pt: '2/2' });
      become({ ...OGRE_FACE, pt: '5/5', annotation: 'Goaded' });
      expect(store.getPreviewCard()).toEqual({ ...ogre, imageUri: 'art', pt: '5/5', annotation: 'Goaded' });
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('keeps the printed power and toughness when only the note changes', () => {
      const { store, become } = board();
      store.setHoveredCard(ogre);
      become({ ...OGRE_FACE, annotation: 'Goaded' });
      expect(store.getPreviewCard()).toEqual({ ...ogre, annotation: 'Goaded' });
      become({ ...OGRE_FACE, annotation: 'Goaded', pt: '5/5' });
      become({ ...OGRE_FACE, pt: '5/5' });
      expect(store.getPreviewCard()).toEqual({ ...ogre, annotation: undefined, pt: '5/5' });
    });

    it('keeps the focused card while the window is away, until something else is previewed', () => {
      const { store, become } = board();
      store.setHoveredCard(BOLT);
      store.setFocusedCard(ogre);
      const pick = store.getPreviewPick();
      store.keepFocusedCard();
      expect(store.getPreviewCard()).toBe(ogre);
      // The pointer leaving a card previews nothing new.
      store.endHover();
      expect(store.getPreviewCard()).toBe(ogre);
      // The card that was covered, which a pile passes as the same object.
      store.setHoveredCard(BOLT);
      expect(store.getPreviewCard()).toBe(BOLT);
      expect(store.getPreviewPick()).toBe(pick + 1);

      store.setFocusedCard(ogre);
      store.keepFocusedCard();
      store.setHoveredCard(null);
      expect(store.getPreviewCard()).toBe(ogre);
      store.setHoveredCard(BOLT);
      store.setFocusedCard(ogre);
      store.keepFocusedCard();
      become(null);
      expect(store.getPreviewCard()).toBe(BOLT);
      become(OGRE_FACE);
      // Back in the window, the focused card covers a hovered one again.
      store.setFocusedCard(ogre, true);
      store.setHoveredCard({ ...BOLT });
      expect(store.getPreviewCard()).toBe(ogre);
    });

    it('counts a new pick only when the player previews another card, an identical copy included', () => {
      const { store, become, faces } = board();
      const COPY = '1-table-11';
      faces.set(COPY, OGRE_FACE);
      const picks = (change: () => void) => {
        const before = store.getPreviewPick();
        change();
        return store.getPreviewPick() - before;
      };
      expect(picks(() => store.setHoveredCard(ogre))).toBe(1);
      expect(picks(() => store.setHoveredCard({ ...ogre }))).toBe(0);
      expect(picks(() => store.setFocusedCard({ ...ogre, source: COPY }))).toBe(1);
      expect(picks(() => store.setFocusedCard(null))).toBe(0);
      expect(picks(() => store.setFocusedCard({ ...ogre, source: COPY }, true))).toBe(0);
      expect(picks(() => become({ name: 'Bears' }, COPY))).toBe(0);
      expect(picks(() => store.setHoveredCard(BOLT))).toBe(0);
      store.setFocusedCard(null);
      expect(store.getPreviewCard()).toBe(BOLT);
      // Shown so far only because the focused card went away.
      expect(picks(() => store.setHoveredCard({ ...BOLT }))).toBe(1);
      expect(picks(() => store.setHoveredCard({ ...BOLT }))).toBe(0);
      expect(picks(() => store.setHoveredCard(null))).toBe(0);
    });
  });
});

describe('CardPreviewContext hooks', () => {
  function Publisher({ renders }: { renders: { count: number } }) {
    renders.count += 1;
    const { setHoveredCard } = useCardPreviewActions();
    return <button onMouseEnter={() => setHoveredCard(BOLT)}>publisher</button>;
  }

  function Reader() {
    const card = useCardPreview();
    return <div data-testid="preview">{card?.name ?? 'none'}</div>;
  }

  function renderWithStore(store: CardPreviewStore, renders: { count: number }) {
    return render(
      <CardPreviewProvider store={store}>
        <Publisher renders={renders} />
        <Reader />
      </CardPreviewProvider>,
    );
  }

  it('updates readers on hover without re-rendering the publishing cards', () => {
    const store = createCardPreviewStore();
    const renders = { count: 0 };
    renderWithStore(store, renders);
    expect(screen.getByTestId('preview')).toHaveTextContent('none');

    fireEvent.mouseEnter(screen.getByText('publisher'));
    expect(screen.getByTestId('preview')).toHaveTextContent('Lightning Bolt');

    for (const card of [OGRE, BOLT, OGRE, null]) {
      act(() => store.setHoveredCard(card));
    }
    expect(screen.getByTestId('preview')).toHaveTextContent('none');
    expect(renders.count).toBe(1);
  });

  it('is inert outside a provider so isolated leaves still render', () => {
    function Isolated() {
      const actions = useCardPreviewActions();
      const card = useCardPreview();
      const big = useBigPreviewCard();
      actions.setHoveredCard(BOLT);
      actions.openBigPreview(BOLT);
      return <div data-testid="isolated">{`${card?.name ?? 'none'}/${big?.name ?? 'none'}`}</div>;
    }
    render(<Isolated />);
    expect(screen.getByTestId('isolated')).toHaveTextContent('none/none');
  });

  it('drops every reader subscription on unmount', () => {
    const store = createCardPreviewStore();
    const live = new Set<() => void>();
    const subscribe = store.subscribe;
    store.subscribe = (listener) => {
      live.add(listener);
      const unsubscribe = subscribe(listener);
      return () => {
        live.delete(listener);
        unsubscribe();
      };
    };
    const { unmount } = renderWithStore(store, { count: 0 });
    expect(live.size).toBeGreaterThan(0);

    unmount();
    expect(live.size).toBe(0);
  });
});

describe('BigCardPreview', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws the zoom for the card in the store and removes it on close', () => {
    const store = createCardPreviewStore();
    render(
      <CardPreviewProvider store={store}>
        <BigCardPreview />
      </CardPreviewProvider>,
    );
    expect(screen.queryByText('Lightning Bolt')).not.toBeInTheDocument();

    act(() => store.openBigPreview(BOLT));
    expect(screen.getByText('Lightning Bolt')).toBeInTheDocument();
    expect(screen.getByText('CardPreviewPane.loading')).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://api.scryfall.com/cards/bolt-id',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    act(() => store.closeBigPreview());
    expect(screen.queryByText('Lightning Bolt')).not.toBeInTheDocument();
  });

  it('opens the zoom beside the card it came from rather than over it', () => {
    const store = createCardPreviewStore();
    render(
      <CardPreviewProvider store={store}>
        <BigCardPreview />
      </CardPreviewProvider>,
    );
    const anchor = { left: 40, top: 300, right: 112, bottom: 402 };
    act(() => store.openBigPreview(BOLT, anchor));
    const zoom = screen.getByTestId('big-card-preview');
    expect(parseFloat(zoom.style.left)).toBeGreaterThan(anchor.right);
  });
});
