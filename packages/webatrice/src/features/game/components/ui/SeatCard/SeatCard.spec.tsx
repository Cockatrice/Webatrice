import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Images } from '@app/images';

import { deferCardImageLookup, lookupGameCard } from '../../../__test-utils__/cardImageLookup';
import { getSettings, settingsStore } from '../../../../../hooks/useSettings';

import { CardPreviewProvider, createCardPreviewStore } from '../CardPreviewContext';
import { CARD_BACK_URL } from './cardSize';
import Card from './SeatCard';

const cardFaceRender = vi.hoisted(() => vi.fn());
vi.mock('@app/hooks', async (importOriginal) => {
  const original = await importOriginal<typeof import('@app/hooks')>();
  return {
    ...original,
    usePreference: (...args: Parameters<typeof original.usePreference>) => {
      cardFaceRender(...args);
      return original.usePreference(...args);
    },
  };
});

vi.mock('../../../services/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/cardImages')>()),
  lookupGameCard: (await import('../../../__test-utils__/cardImageLookup')).lookupGameCard,
}));

describe('SeatCard', () => {
  it('rerenders only card faces whose shallow props change', async () => {
    const counters = [{ id: 0, value: 2 }];
    const Faces = ({ changedName, stableCounters }: { changedName: string; stableCounters: typeof counters }) => (
      <>
        <Card name="Grizzly Bears" counters={stableCounters} />
        <Card name={changedName} />
      </>
    );
    const view = render(<Faces changedName="Shock" stableCounters={counters} />);
    cardFaceRender.mockClear();

    view.rerender(<Faces changedName="Lightning Bolt" stableCounters={counters} />);

    expect(cardFaceRender).toHaveBeenCalledOnce();
    expect(screen.queryByText('Shock')).not.toBeInTheDocument();
    expect(screen.getByText('Lightning Bolt')).toBeInTheDocument();

    cardFaceRender.mockClear();
    view.rerender(<Faces changedName="Lightning Bolt" stableCounters={[{ id: 0, value: 3 }]} />);

    expect(cardFaceRender).toHaveBeenCalledOnce();
    expect(screen.getByText('3')).toBeInTheDocument();

    // Count the two synchronous prop changes separately from the image updates.
    await waitFor(() => expect(view.container.querySelectorAll('img[src*="cards.scryfall.io"]')).toHaveLength(2));
  });

  it('draws its name, P/T and annotation in the over-art colours, whatever the theme', async () => {
    await act(async () => render(<Card name="Grizzly Bears" pt="2/2" basePT="2/2" annotation="token" />));
    for (const text of ['Grizzly Bears', '2/2', 'token']) {
      expect(screen.getByText(text)).toHaveClass('bg-over-art-backdrop', 'text-over-art-text');
    }
  });

  it('puts a tapped attachment name on its exposed spine and keeps the tap arrow', async () => {
    const { container } = await act(async () => render(<Card name="Rancor" attachmentEdge="left" tapped />));
    const spine = container.querySelector('.seat-card-spine');
    expect(spine).toHaveTextContent('Rancor');
    expect(spine).toHaveAttribute('data-attachment-edge', 'left');
    expect(container.querySelector('.seat-card-stats svg')).toBeInTheDocument();
  });

  it.each(['top', 'above-sibling', 'corner'] as const)('marks the horizontal name for the %s edge', async (edge) => {
    const { container } = await act(async () => render(
      <Card name="Pacifism" attachmentEdge={edge} tapped={false} />,
    ));
    const title = container.querySelector('.seat-card-name');
    expect(title).toHaveTextContent('Pacifism');
    expect(title).toHaveAttribute('data-attachment-edge', edge);
  });

  it('keeps names horizontal for a counter, a note or a face-down id on the left edge', async () => {
    const { container } = await act(async () => render(
      <>
        <Card name="Rancor" tapped attachmentEdge="left" counters={[{ id: 0, value: 3 }]} />
        <Card name="Pacifism" tapped attachmentEdge="left" annotation="token" />
        <Card name="Secret" tapped attachmentEdge="left" faceDown id="12" />
      </>,
    ));
    for (const name of ['Rancor', 'Pacifism', '# 12']) {
      expect(screen.getByText(name).parentElement).toHaveClass('seat-card-name');
    }
    expect(container.querySelector('.seat-card-counters')).toHaveTextContent('3');
    expect(container.querySelector('.seat-card-note')).toHaveTextContent('token');
    expect(container.outerHTML).not.toMatch(/secret/i);
  });

  it('keeps a tapped, face-down attachment private even without an id', () => {
    const preview = createCardPreviewStore();
    const { container } = render(
      <CardPreviewProvider store={preview}>
        <Card name="Secret" imageUri="secret.jpg" tapped attachmentEdge="top" faceDown pt="2/2" counters={[{ id: 0, value: 3 }]} />
      </CardPreviewProvider>,
    );
    const card = container.querySelector('.seat-card')!;
    expect(imgSrc(container)).toBe(CARD_BACK_URL);
    expect(lookupGameCard).not.toHaveBeenCalled();
    expect(card).toHaveTextContent('# ?');
    expect(card).toHaveTextContent('2/2');
    expect(card).toHaveTextContent('3');
    expect(card.outerHTML).not.toMatch(/secret/i);
    fireEvent.mouseEnter(card);
    fireEvent.mouseDown(card, { button: 1 });
    expect(preview.getPreviewCard()).toBeNull();
    expect(preview.getBigPreviewCard()).toBeNull();
  });

  it('names each counter in its tooltip, where the badge shows its type only as a colour', async () => {
    const { container } = await act(async () => render(
      <Card name="Grizzly Bears" counters={[{ id: 0, value: 2 }, { id: 3, value: 1 }]} />,
    ));
    expect(container.querySelector('.seat-card')?.getAttribute('title')?.split('\n')).toHaveLength(3);
  });

  it('keeps all six counter values and the full note on a tapped card', async () => {
    const annotation = 'Returning to hand at end of turn';
    const counters = [12, 24, 36, 48, 60, 72].map((value, id) => ({ id, value }));
    const { container } = await act(async () => render(
      <Card name="Grizzly Bears" tapped counters={counters} annotation={annotation} pt="3/3" />,
    ));
    for (const { value } of counters) {
      expect(screen.getByText(String(value))).toBeInTheDocument();
    }
    expect(screen.getByText(annotation)).toBeInTheDocument();
    expect(container.querySelector('.seat-card')?.getAttribute('title')).toContain(annotation);
    expect(screen.getByText('3/3')).toBeInTheDocument();
  });

  it('draws a modified P/T in desktop\'s orange, from its token', async () => {
    await act(async () => render(<Card name="Grizzly Bears" pt="3/3" basePT="2/2" />));
    expect(screen.getByText('3/3')).toHaveClass('text-pt-modified');
    expect(screen.getByText('3/3')).not.toHaveClass('text-over-art-text');
  });

  describe('"Display card names on cards having a picture"', () => {
    afterEach(() => {
      cleanup();
      settingsStore.reset();
    });

    const namesOff = async () => {
      const settings = await getSettings();
      await act(async () => {
        settingsStore.setValue(Object.assign(settings, { displayCardNames: false }));
      });
    };

    it('names a card with a picture only while the option is on', async () => {
      const { container } = render(<Card name="Grizzly Bears" />);
      await waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toContain('cards.scryfall.io'));
      fireEvent.load(container.querySelector('img')!);
      expect(screen.getByText('Grizzly Bears')).toBeInTheDocument();
      await namesOff();
      expect(screen.queryByText('Grizzly Bears')).not.toBeInTheDocument();
    });

    it('keeps names off when a pictured attachment taps and untaps', async () => {
      await namesOff();
      const view = render(<Card name="Rancor" attachmentEdge="left" tapped={false} />);
      await waitFor(() => expect(imgSrc(view.container)).toContain('cards.scryfall.io'));
      fireEvent.load(view.container.querySelector('img')!);
      for (const tapped of [true, false]) {
        view.rerender(<Card name="Rancor" attachmentEdge="left" tapped={tapped} />);
        expect(screen.queryByText('Rancor')).not.toBeInTheDocument();
      }
    });

    it('always names a face-down card, and a card whose picture is loading or failed to load', async () => {
      await namesOff();
      const faceDown = render(<Card name="Morph" id="12" faceDown />);
      expect(screen.getByText('# 12')).toBeInTheDocument();

      faceDown.unmount();
      const { container: loading, unmount } = render(<Card name="Grizzly Bears" />);
      expect(screen.getByText('Grizzly Bears')).toBeInTheDocument();
      await waitFor(() => expect(loading.querySelector('img')?.getAttribute('src')).toContain('cards.scryfall.io'));
      fireEvent.load(loading.querySelector('img')!);
      expect(screen.queryByText('Grizzly Bears')).not.toBeInTheDocument();

      unmount();
      const lookup = deferCardImageLookup();
      const { container: missing } = render(<Card name="Homemade Token" />);
      // Let CardImage reset its error state for the new source before firing the error.
      await lookup.finish();
      expect(imgSrc(missing)).toContain('cards.scryfall.io');
      fireEvent.error(missing.querySelector('img')!);
      expect(imgSrc(missing)).toBe(Images.Logo);
      expect(screen.getByText('Homemade Token')).toBeInTheDocument();
    });
  });
});

const ID = '0f1a2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b';

const imgSrc = (container: HTMLElement) => container.querySelector('img')?.getAttribute('src');

describe('SeatCard image', () => {
  it('loads the chosen printing by Scryfall id', async () => {
    const lookup = deferCardImageLookup();
    const expected = `https://cards.scryfall.io/large/front/0/f/${ID}.jpg`;
    const { container } = render(<Card name="Rhino, Warrior Token" scryfallId={ID} />);
    expect(imgSrc(container)).toBe(expected);
    expect(lookup.request).toHaveBeenCalledWith('Rhino, Warrior Token');
    await lookup.finish();
    expect(imgSrc(container)).toBe(expected);
  });

  it('waits for metadata instead of using a name-only image request', async () => {
    const { container } = render(<Card name="Rhino, Warrior Token" />);
    expect(imgSrc(container)).not.toContain('api.scryfall.com');
    await waitFor(() => expect(imgSrc(container)).toBe('https://cards.scryfall.io/large/front/r/e/resolved-id.jpg'));
  });
});
