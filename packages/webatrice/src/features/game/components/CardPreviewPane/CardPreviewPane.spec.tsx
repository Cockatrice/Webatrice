import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { deferCardImageLookup } from '../../__test-utils__/cardImageLookup';
import { CardPreviewProvider, createCardPreviewStore } from '../ui/CardPreviewContext';
import CardPreviewPane from './CardPreviewPane';

vi.mock('../CardPreviewPopup/useCardPreviewPopup', () => ({
  useCardPreviewPopup: () => ({ isOpen: false, toggle: vi.fn() }),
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

  it('moves focus to the description only when the pressed link or Back button goes', async () => {
    const parts: Record<string, string> = { Opt: 'Sapling', Sapling: 'Seedling' };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const name = Object.keys(parts).find((known) => String(url).includes(known)) ?? 'Seedling';
      return new Response(JSON.stringify({ id: name, name, all_parts: [{ id: parts[name], name: parts[name], component: 'token' }] }));
    }));
    window.localStorage.setItem('webatrice.cardPreviewMode', 'text');
    const user = userEvent.setup();
    hover({ name: 'Opt' });
    const press = async (name: string) => {
      const button = await screen.findByRole('button', { name });
      for (let i = 0; i < 10 && document.activeElement !== button; i++) {
        await user.tab();
      }
      expect(button).toHaveFocus();
      await user.keyboard('{Enter}');
    };
    const description = () => screen.getByRole('group', { name: 'CardPreviewPane.modeDescription' });

    await press('Sapling');
    expect(description()).toHaveFocus();
    await press('Seedling');
    expect(description()).toHaveFocus();
    await user.tab();
    const back = screen.getByRole('button', { name: 'CardPreviewPane.backTo' });
    expect(back).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(back).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(back).not.toBeInTheDocument();
    expect(description()).toHaveFocus();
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
