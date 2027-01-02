import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import CardPreviewPane from '../CardPreviewPane/CardPreviewPane';
import { CardPreviewProvider, createCardPreviewStore, type BoardCardFace } from '../ui/CardPreviewContext';
import CardPreviewPopupPage from './CardPreviewPopupPage';
import type { CardPreviewMessage } from './cardPreviewChannel';

vi.mock('../../services/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/cardImages')>()),
  lookupGameCard: (await import('../../__test-utils__/cardImageLookup')).lookupGameCard,
}));

/** Delivers at once, except what the popup sends while `holding`. */
const wire = { channels: new Set<HeldChannel>(), holding: false, held: [] as CardPreviewMessage[] };
class HeldChannel extends EventTarget {
  constructor() {
    super();
    wire.channels.add(this);
  }
  postMessage(message: CardPreviewMessage) {
    if (wire.holding && (message.kind === 'navigate' || message.kind === 'back')) {
      wire.held.push(message);
    } else {
      deliver(message, this);
    }
  }
  close() {
    wire.channels.delete(this);
  }
}
function deliver(message: CardPreviewMessage, from?: HeldChannel) {
  [...wire.channels].filter((channel) => channel !== from)
    .forEach((channel) => channel.dispatchEvent(new MessageEvent('message', { data: structuredClone(message) })));
}

const OGRE: BoardCardFace = { name: 'Ogre', scryfallId: 'ogre' };
const A = '1-table-10';
const B = '1-table-11';
const card = (source: string) => ({ name: 'Ogre', scryfallId: 'ogre', source });

function playGame() {
  const faces = new Map<string, BoardCardFace>([[A, OGRE], [B, OGRE]]);
  const store = createCardPreviewStore((source) => faces.get(source));
  const main = render(<CardPreviewProvider store={store}><CardPreviewPane /></CardPreviewProvider>);
  fireEvent.click(within(main.container).getByRole('button', { name: 'CardPreviewPane.openPreview' }));
  const become = (source: string, face: BoardCardFace) => act(() => {
    faces.set(source, face);
    store.refreshBoardCards();
  });
  return { store, become, ...main };
}

describe('links and Back in the pop-out', () => {
  let popup: HTMLElement;
  const shows = (text: string) => waitFor(() => expect(popup).toHaveTextContent(text));
  const link = (name: string) => within(popup).getByRole('button', { name });
  const back = () => link('CardPreviewPane.backTo');
  const press = (button: HTMLElement) => act(() => void fireEvent.click(button));
  /** Presses a button whose message is still on its way when `meanwhile` happens. */
  const pressLate = async (button: HTMLElement, meanwhile: () => unknown) => {
    wire.holding = true;
    press(button);
    wire.holding = false;
    await meanwhile();
    act(() => wire.held.splice(0).forEach((message) => deliver(message)));
  };

  beforeEach(() => {
    wire.held = [];
    vi.stubGlobal('BroadcastChannel', HeldChannel);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const { pathname, searchParams } = new URL(url);
      const id = searchParams.get('exact') ?? pathname.split('/').at(-1)!;
      const next = { ogre: 'Token', Token: 'Seed' }[id];
      return new Response(JSON.stringify({
        id, name: id, oracle_text: `Text of ${id}.`, all_parts: next ? [{ id: next, name: next, component: 'token' }] : [],
      }));
    }));
    vi.spyOn(window, 'open').mockReturnValue({ closed: false, close: () => {} } as Window);
    window.localStorage.setItem('webatrice.cardPreviewMode', 'text');
    popup = render(<CardPreviewPopupPage />).container;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('follow links and go back through the whole history, and keep working when power or toughness changes', async () => {
    const { store, become } = playGame();
    act(() => store.setHoveredCard(card(A)));
    await shows('Text of ogre.');
    await pressLate(link('Token'), () => become(A, { ...OGRE, pt: '4/4' }));
    await shows('Text of Token.');
    press(link('Seed'));
    await shows('Text of Seed.');
    press(back());
    await shows('Text of Token.');
    press(back());
    await shows('Text of ogre.');
    expect(within(popup).queryByRole('button', { name: 'CardPreviewPane.backTo' })).toBeNull();
  });

  it('do not clear the text when an identical copy takes over', async () => {
    const { store } = playGame();
    act(() => store.setHoveredCard(card(A)));
    await shows('Text of ogre.');
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(popup.textContent!));
    watch.observe(popup, { childList: true, subtree: true, characterData: true });
    act(() => store.setFocusedCard(card(B)));
    await act(async () => {});
    watch.disconnect();
    expect(seen.filter((text) => !text.includes('Text of ogre.'))).toEqual([]);
    press(link('Token'));
    await shows('Text of Token.');
  });

  it.each<[string, (game: ReturnType<typeof playGame>) => unknown]>([
    ['the focused copy is hidden and an identical one shows', ({ become }) => become(B, null)],
    ['the focused copy gets another name on the same printing', ({ become }) => become(B, { name: 'Night Ogre', scryfallId: 'ogre' })],
    ['an identical copy is previewed and then the first again', ({ store }) => {
      act(() => store.setFocusedCard(null));
      act(() => store.setFocusedCard(card(B)));
    }],
    ['the copy is hidden and shown again', ({ become }) => {
      become(B, null);
      become(B, OGRE);
    }],
  ])('ignore a late link when %s', async (_why, meanwhile) => {
    const game = playGame();
    act(() => game.store.setHoveredCard(card(A)));
    act(() => game.store.setFocusedCard(card(B)));
    await shows('Text of ogre.');
    await pressLate(link('Token'), () => meanwhile(game));
    await act(async () => {});
    expect(popup).not.toHaveTextContent('Text of Token.');
    expect(within(popup).queryByRole('button', { name: 'CardPreviewPane.backTo' })).toBeNull();
    // What is shown now still works.
    await shows('Token');
    press(link('Token'));
    await shows('Text of Token.');
  });

  it.each<[string, string, (game: ReturnType<typeof playGame>) => unknown]>([
    ['a card was opened by itself', 'Text of Elf.', ({ store }) => act(() => store.showCardInfo({ name: 'Elf' }))],
    ['the history went further', 'Text of Seed.', () => press(link('Seed'))],
    ['another copy has its own history', 'Text of Token.', async ({ store }) => {
      act(() => store.setHoveredCard(card(B)));
      await shows('Text of ogre.');
      press(link('Token'));
    }],
  ])('ignore a late Back when %s', async (_why, text, meanwhile) => {
    const game = playGame();
    act(() => game.store.setHoveredCard(card(A)));
    await shows('Text of ogre.');
    press(link('Token'));
    await shows('Text of Token.');
    await pressLate(back(), () => meanwhile(game));
    await act(async () => {});
    await shows(text);
    press(back());
    await waitFor(() => expect(popup).not.toHaveTextContent(text));
  });

  it.each([
    ['Back', 'CardPreviewPane.backTo'], ['a link', 'Seed'],
  ])('ignore %s that arrives while a card opened by itself is being drawn', async (_what, name) => {
    const { store } = playGame();
    act(() => store.setHoveredCard(card(A)));
    await shows('Text of ogre.');
    press(link('Token'));
    await shows('Text of Token.');
    wire.holding = true;
    press(link(name));
    wire.holding = false;
    // Let React draw by itself, so the message can land between its steps.
    const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    scope.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      store.showCardInfo({ name: 'Elf' });
      await Promise.resolve();
      wire.held.splice(0).forEach((message) => deliver(message));
      await new Promise((resolve) => setTimeout(resolve, 50));
    } finally {
      scope.IS_REACT_ACT_ENVIRONMENT = true;
    }
    await shows('Text of Elf.');
    press(back());
    await shows('Text of Token.');
  });

  it('ignore what was pressed in an earlier game', async () => {
    const first = playGame();
    act(() => first.store.setHoveredCard(card(A)));
    await shows('Text of ogre.');
    press(link('Token'));
    await shows('Text of Token.');
    press(back());
    await shows('Text of ogre.');
    await pressLate(link('Token'), () => {
      first.unmount();
      const { store } = playGame();
      act(() => store.setHoveredCard(card(A)));
    });
    await shows('Text of ogre.');
    expect(popup).not.toHaveTextContent('Text of Token.');
    press(link('Token'));
    await shows('Text of Token.');
  });

  it('name nothing but the card that was chosen', async () => {
    const { store } = playGame();
    act(() => store.setHoveredCard(card(A)));
    await shows('Text of ogre.');
    wire.holding = true;
    press(link('Token'));
    wire.holding = false;
    expect(JSON.stringify(wire.held)).not.toMatch(/ogre|table/i);
    expect(screen.queryByText('Text of Token.')).toBeNull();
  });
});
