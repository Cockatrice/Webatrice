import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { deferCardImageLookup } from '../../__test-utils__/cardImageLookup';
import { CardPreviewProvider, createCardPreviewStore, type BoardCardFace } from '../ui/CardPreviewContext';
import { useCardPreviewPopup } from '../CardPreviewPopup/useCardPreviewPopup';
import CardPreviewPane from './CardPreviewPane';

vi.mock('../CardPreviewPopup/useCardPreviewPopup', () => ({
  useCardPreviewPopup: vi.fn(() => ({ isOpen: false, toggle: vi.fn() })),
}));

vi.mock('../../services/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/cardImages')>()),
  lookupGameCard: (await import('../../__test-utils__/cardImageLookup')).lookupGameCard,
}));

const ID = '0f1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b';

function hover(card: { name: string; scryfallId?: string }) {
  const store = createCardPreviewStore();
  const { container } = render(
    <CardPreviewProvider store={store}>
      <CardPreviewPane />
    </CardPreviewProvider>,
  );
  act(() => store.setHoveredCard(card));
  return container.querySelector('img[src*="scryfall"]')?.getAttribute('src');
}

describe('CardPreviewPane', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: 'resolved-id', name: 'Rhino, Warrior' }))));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('previews the hovered printing by Scryfall id', async () => {
    const lookup = deferCardImageLookup();
    const expected = `https://cards.scryfall.io/large/front/0/f/${ID}.jpg`;
    const initial = hover({ name: 'Rhino, Warrior Token', scryfallId: ID });
    expect(initial).toBe(expected);
    expect(lookup.request).toHaveBeenCalledWith('Rhino, Warrior Token');
    await lookup.finish();
    expect(document.querySelector('img[src*="scryfall"]')?.getAttribute('src')).toBe(expected);
  });

  it('waits for a name-only card, then previews the shared CDN image', async () => {
    expect(hover({ name: 'Rhino, Warrior Token' })).toBeUndefined();
    await waitFor(() => expect(document.querySelector('img[src*="cards.scryfall.io"]'))
      .toHaveAttribute('src', 'https://cards.scryfall.io/large/front/r/e/resolved-id.jpg'));
  });

  it('is a labelled region offering the desktop Image, Description and Both views', () => {
    render(
      <CardPreviewProvider store={createCardPreviewStore()}>
        <CardPreviewPane />
      </CardPreviewProvider>,
    );
    expect(screen.getByRole('region', { name: 'CardPreviewPane.label' })).toBeInTheDocument();
    const modes = screen.getByRole('radiogroup', { name: 'CardPreviewPane.modes' });
    expect(within(modes).getByRole('radio', { name: 'CardPreviewPane.modeImage' })).toBeChecked();
    fireEvent.click(within(modes).getByRole('radio', { name: 'CardPreviewPane.modeBoth' }));
    expect(within(modes).getByRole('radio', { name: 'CardPreviewPane.modeBoth' })).toBeChecked();
    expect(window.localStorage.getItem('webatrice.cardPreviewMode')).toBe('both');
    expect(screen.getAllByText('CardPreviewPane.hoverToPreview').length).toBeGreaterThan(0);
  });

  describe('following related cards', () => {
    const PARTS: Record<string, string | undefined> = { Opt: 'Sapling', Sapling: 'Seedling' };
    const description = () => screen.getByRole('group', { name: 'CardPreviewPane.modeDescription' });
    const back = () => screen.queryByRole('button', { name: 'CardPreviewPane.backTo' });
    const link = (name: string) => screen.findByRole('button', { name });

    function open() {
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const name = ['Opt', 'Sapling', 'Seedling'].find((known) => String(url).includes(known))!;
        const part = PARTS[name];
        return new Response(JSON.stringify({ id: name, name, all_parts: part ? [{ id: part, name: part, component: 'token' }] : [] }));
      }));
      window.localStorage.setItem('webatrice.cardPreviewMode', 'text');
      const store = createCardPreviewStore();
      render(
        <CardPreviewProvider store={store}>
          <button type="button">Outside</button>
          <CardPreviewPane />
        </CardPreviewProvider>,
      );
      const user = userEvent.setup();
      const press = async (button: HTMLElement) => {
        for (let i = 0; i < 10 && document.activeElement !== button; i++) {
          await user.tab();
        }
        expect(button).toHaveFocus();
        await user.keyboard('{Enter}');
      };
      return { store, press };
    }

    it('keeps focus on Back until the hovered card is reached, then moves it to the description', async () => {
      const { store, press } = open();
      act(() => store.setHoveredCard({ name: 'Opt' }));
      await press(await link('Sapling'));
      expect(description()).toHaveFocus();
      await press(await link('Seedling'));
      expect(description()).toHaveFocus();
      await press(back()!);
      await link('Seedling');
      expect(back()).toHaveFocus();
      await press(back()!);
      await link('Sapling');
      expect(back()).not.toBeInTheDocument();
      expect(description()).toHaveFocus();
    });

    it('moves focus to the description when Back reaches the first card opened with nothing hovered', async () => {
      const { store, press } = open();
      act(() => store.showCardInfo({ name: 'Opt' }));
      await press(await link('Sapling'));
      await press(await link('Seedling'));
      await press(back()!);
      await link('Seedling');
      expect(back()).toHaveFocus();
      await press(back()!);
      await link('Sapling');
      expect(back()).not.toBeInTheDocument();
      expect(description()).toHaveFocus();
    });

    it('moves focus from a link to the description when another card is previewed', async () => {
      const { store, press } = open();
      act(() => store.setHoveredCard({ name: 'Opt' }));
      await press(await link('Sapling'));
      (await link('Seedling')).focus();
      act(() => store.setHoveredCard({ name: 'Seedling' }));
      expect(description()).toHaveFocus();
      await waitFor(() => expect(screen.queryByText('CardPreviewPane.loading')).not.toBeInTheDocument());
      expect(description()).toHaveFocus();
    });

    it('moves focus from Back to the description when another card is previewed', async () => {
      const { store, press } = open();
      act(() => store.setHoveredCard({ name: 'Opt' }));
      await press(await link('Sapling'));
      await link('Seedling');
      back()!.focus();
      act(() => store.setHoveredCard({ name: 'Sapling' }));
      expect(back()).not.toBeInTheDocument();
      expect(description()).toHaveFocus();
      // The new card's link loads later and leaves focus alone.
      await link('Seedling');
      expect(description()).toHaveFocus();
    });

    it('moves focus to the chosen view when the preview clears', async () => {
      const { store } = open();
      act(() => store.setHoveredCard({ name: 'Opt' }));
      (await link('Sapling')).focus();
      act(() => store.setHoveredCard(null));
      expect(screen.getByRole('radio', { name: 'CardPreviewPane.modeDescription' })).toHaveFocus();
      act(() => store.setHoveredCard({ name: 'Opt' }));
      await link('Sapling');
      expect(screen.getByRole('radio', { name: 'CardPreviewPane.modeDescription' })).toHaveFocus();
    });

    it('leaves focus outside the description alone', async () => {
      const { store } = open();
      const outside = screen.getByRole('button', { name: 'Outside' });
      outside.focus();
      act(() => store.showCardInfo({ name: 'Opt' }));
      // Some browsers don't focus a button when it is clicked.
      fireEvent.click(await link('Sapling'));
      await link('Seedling');
      expect(outside).toHaveFocus();
      fireEvent.click(back()!);
      await link('Sapling');
      expect(back()).not.toBeInTheDocument();
      expect(outside).toHaveFocus();

      (await link('Sapling')).focus();
      outside.focus();
      act(() => store.setHoveredCard({ name: 'Seedling' }));
      expect(outside).toHaveFocus();
      act(() => store.setHoveredCard(null));
      expect(outside).toHaveFocus();
    });
  });

  describe('a board card that is hidden', () => {
    const SOURCE = '1-table-10';
    const answers = new Map<string, (detail: object) => void>();

    function open() {
      answers.clear();
      // Answers even after the request is cancelled, as one already on its way can.
      vi.stubGlobal('fetch', vi.fn((url: string) => new Promise((resolve) => {
        answers.set(new URL(url).pathname.split('/').at(-1)!, (detail) => resolve(new Response(JSON.stringify(detail))));
      })));
      window.localStorage.setItem('webatrice.cardPreviewMode', 'text');
      let face: BoardCardFace = { name: 'Ogre', scryfallId: 'ogre' };
      const store = createCardPreviewStore(() => face);
      render(<CardPreviewProvider store={store}><CardPreviewPane /></CardPreviewProvider>);
      return Object.assign(store, {
        become: (next: BoardCardFace) => {
          face = next;
          store.refreshBoardCards();
        },
      });
    }
    const pane = () => screen.getByTestId('card-preview-pane');
    const answer = async (id: string, name: string) => {
      await waitFor(() => expect(answers.has(id)).toBe(true));
      await act(async () => answers.get(id)!({
        id, name, oracle_text: `Text of ${name}`, all_parts: [{ id: 'token', name: 'Token', component: 'token' }],
      }));
    };

    it('ignores its text when that arrives late, before or after another card is shown', async () => {
      const store = open();
      act(() => store.setHoveredCard({ name: 'Ogre', scryfallId: 'ogre', source: SOURCE }));
      await waitFor(() => expect(answers.has('ogre')).toBe(true));
      act(() => store.become(null));
      await answer('ogre', 'Ogre');
      expect(pane()).toHaveTextContent('CardPreviewPane.hoverToPreview');
      act(() => store.become({ name: 'Bears', scryfallId: 'bears' }));
      await answer('bears', 'Bears');
      await waitFor(() => expect(pane()).toHaveTextContent('Text of Bears'));
      expect(pane()).not.toHaveTextContent('Ogre');
    });

    it('never draws one card with the text of another', async () => {
      const store = open();
      act(() => store.setHoveredCard({ name: 'Ogre', scryfallId: 'ogre', source: SOURCE }));
      await answer('ogre', 'Ogre');
      await waitFor(() => expect(pane()).toHaveTextContent('Text of Ogre'));
      const seen: string[] = [];
      const watch = new MutationObserver(() => seen.push(pane().textContent!));
      watch.observe(pane(), { childList: true, subtree: true, characterData: true });
      act(() => store.become({ name: 'Bears', scryfallId: 'bears' }));
      await answer('bears', 'Bears');
      await waitFor(() => expect(pane()).toHaveTextContent('Text of Bears'));
      watch.disconnect();
      expect(seen.filter((text) => text.includes('Ogre'))).toEqual([]);
    });

    it('takes a link from the pop-out only for the card it still shows', async () => {
      const store = open();
      const follow = (from: string) => act(() => vi.mocked(useCardPreviewPopup).mock.lastCall![4]!({ name: 'Token' }, from));
      act(() => store.setHoveredCard({ name: 'Opt', scryfallId: 'opt' }));
      act(() => store.setFocusedCard({ name: 'Ogre', scryfallId: 'ogre', source: SOURCE }));
      act(() => store.become(null));
      follow('ogre');
      expect(pane()).toHaveTextContent('Opt');
      expect(pane()).not.toHaveTextContent('Token');
      follow('opt');
      expect(pane()).toHaveTextContent('Token');
    });

    it('keeps a card opened by itself when previews end or focus comes back, and replaces it with a new one', async () => {
      const store = open();
      const ogre = { name: 'Ogre', scryfallId: 'ogre', source: SOURCE };
      act(() => store.setHoveredCard({ name: 'Opt', scryfallId: 'opt' }));
      act(() => store.setFocusedCard(ogre));
      act(() => store.showCardInfo({ name: 'Elf' }));
      for (const change of [
        () => store.setFocusedCard(null),
        () => store.setFocusedCard({ ...ogre }, true),
        () => store.become(null),
        () => store.become(undefined),
        () => store.setHoveredCard(null),
      ]) {
        act(change);
        expect(pane()).toHaveTextContent('Elf');
      }
      expect(pane()).not.toHaveTextContent('CardPreviewPane.backTo');
      act(() => store.setHoveredCard({ name: 'Opt', scryfallId: 'opt' }));
      expect(pane()).toHaveTextContent('Opt');
      expect(pane()).not.toHaveTextContent('Elf');
    });

    it('moves focus from its related link to the chosen view', async () => {
      const store = open();
      act(() => store.setHoveredCard({ name: 'Ogre', scryfallId: 'ogre', source: SOURCE }));
      await answer('ogre', 'Ogre');
      (await screen.findByRole('button', { name: 'Token' })).focus();
      act(() => store.become(null));
      expect(screen.getByRole('radio', { name: 'CardPreviewPane.modeDescription' })).toHaveFocus();
    });
  });

  it('hides and shows the card info, remembering the choice', () => {
    window.localStorage.removeItem('webatrice.cardPreviewHidden');
    render(
      <CardPreviewProvider store={createCardPreviewStore()}>
        <CardPreviewPane />
      </CardPreviewProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'CardPreviewPane.hide' }));
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryByText('CardPreviewPane.hoverToPreview')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('webatrice.cardPreviewHidden')).toBe('1');
    const show = screen.getByRole('button', { name: 'CardPreviewPane.show' });
    expect(show).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(show);
    expect(screen.getByRole('radiogroup', { name: 'CardPreviewPane.modes' })).toBeInTheDocument();
    window.localStorage.removeItem('webatrice.cardPreviewHidden');
    window.localStorage.removeItem('webatrice.cardPreviewMode');
  });
});
