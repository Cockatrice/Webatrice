import { act, render, waitFor } from '@testing-library/react';

import { deferCardImageLookup } from '../../__test-utils__/cardImageLookup';
import type { CardPreviewMessage } from './cardPreviewChannel';
import CardPreviewPopupPage from './CardPreviewPopupPage';

const channel = vi.hoisted(() => ({ handler: null as ((msg: CardPreviewMessage) => void) | null }));

vi.mock('./cardPreviewChannel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cardPreviewChannel')>()),
  postCardPreviewMessage: vi.fn(),
  subscribeToCardPreviewChannel: (handler: (msg: CardPreviewMessage) => void) => {
    channel.handler = handler;
    return () => {};
  },
}));

vi.mock('../../services/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/cardImages')>()),
  lookupGameCard: (await import('../../__test-utils__/cardImageLookup')).lookupGameCard,
}));

const ID = '0f1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b';

function showCard(card: { name: string; scryfallId?: string }) {
  const { container } = render(<CardPreviewPopupPage />);
  act(() => channel.handler?.({ kind: 'card', card }));
  return container;
}

describe('CardPreviewPopupPage image', () => {
  it('shows the chosen printing by Scryfall id', async () => {
    const lookup = deferCardImageLookup();
    const expected = `https://cards.scryfall.io/large/front/0/f/${ID}.jpg`;
    const container = showCard({ name: 'Rhino, Warrior Token', scryfallId: ID });
    expect(container.querySelector('img')?.getAttribute('src')).toBe(expected);
    expect(lookup.request).toHaveBeenCalledWith('Rhino, Warrior Token');
    await lookup.finish();
    expect(container.querySelector('img')?.getAttribute('src')).toBe(expected);
  });

  it('waits for a name-only card to resolve, then uses the shared CDN URL', async () => {
    const container = showCard({ name: 'Rhino, Warrior Token' });
    expect(container.querySelector('img')?.getAttribute('src')).not.toContain('api.scryfall.com');
    await waitFor(() => expect(container.querySelector('img'))
      .toHaveAttribute('src', 'https://cards.scryfall.io/large/front/r/e/resolved-id.jpg'));
  });
});

describe('CardPreviewPopupPage text', () => {
  const send = (msg: CardPreviewMessage) => act(() => channel.handler?.(msg));

  it('drops the last card\'s text with the card, even before the new text is sent', () => {
    const { container } = render(<CardPreviewPopupPage />);
    send({ kind: 'card', card: { name: 'Ogre', scryfallId: 'ogre' } });
    send({ kind: 'mode', mode: 'text', detail: { name: 'Ogre', oracle_text: 'Ogre text' }, fetchState: 'loaded' });
    send({ kind: 'card', card: { name: 'Ogre', scryfallId: 'ogre', imageUri: 'other' } });
    expect(container).toHaveTextContent('Ogre text');
    send({ kind: 'card', card: { name: 'Bears', scryfallId: 'bears' } });
    expect(container).not.toHaveTextContent('Ogre');
    send({ kind: 'card', card: null });
    expect(container).not.toHaveTextContent('Bears');
  });
});
