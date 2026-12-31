import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { lookupCards, parseCod, type LookupResult } from '@app/services';

import { ImportDeckDialog } from './ImportDeckDialog';

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  lookupCards: vi.fn(),
}));

const COD = '<cockatrice_deck version="1"><deckname>From File</deckname><format>legacy</format>'
  + '<comments>{"v":1,"updatedAt":"x","priceUsd":5}</comments>'
  + '<zone name="main"><card number="4" name="Lightning Bolt"/></zone></cockatrice_deck>';

function fileInput(): HTMLInputElement {
  return screen.getByLabelText('ImportDeckDialog.uploadFile', { selector: 'input' }) as HTMLInputElement;
}

describe('ImportDeckDialog', () => {
  it('rejects a paste with no recognisable cards', () => {
    render(<ImportDeckDialog open onClose={() => {}} onImport={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('ImportDeckDialog.placeholder'), { target: { value: '???' } });
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.next' }));
    expect(screen.getByRole('alert')).toHaveTextContent('DeckImport.error.noCards');
    expect(lookupCards).not.toHaveBeenCalled();
  });

  it('resolves a paste, reviews matched and unknown cards, then imports the .cod', async () => {
    vi.mocked(lookupCards).mockResolvedValue(new Map([
      ['Sol Ring', { found: true, source: 'scryfall', name: 'Sol Ring', printings: [] }],
    ]));
    const onImport = vi.fn((_xml: string, _colors: string) => true);
    render(<ImportDeckDialog open onClose={() => {}} onImport={onImport} />);

    fireEvent.change(screen.getByPlaceholderText('ImportDeckDialog.placeholder'), {
      target: { value: '1 Sol Ring\n2 Nope\n???' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.next' }));

    expect(await screen.findByText('ImportDeckDialog.review.matched')).toBeInTheDocument();
    expect(screen.getByText('ImportDeckDialog.review.missing')).toBeInTheDocument();
    expect(screen.getByText(/ImportDeckDialog.review.ignored/)).toBeInTheDocument();
    expect(screen.getByText('???')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Common.action.back' }));
    expect(screen.getByPlaceholderText('ImportDeckDialog.placeholder')).toHaveValue('1 Sol Ring\n2 Nope\n???');
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ImportDeckDialog.importCards' }));

    expect(screen.getByText('ImportDeckDialog.importing')).toBeInTheDocument();
    const deck = parseCod(onImport.mock.calls[0][0]);
    expect(deck.cards.map((c) => [c.name, c.quantity])).toEqual([['Sol Ring', 1], ['Nope', 2]]);
  });

  it('marks cards Scryfall gave no answer about, and checks only those again', async () => {
    const found = (name: string): LookupResult => ({ found: true, source: 'scryfall', name, printings: [] });
    vi.mocked(lookupCards).mockReset().mockResolvedValueOnce(new Map([
      ['Sol Ring', found('Sol Ring')],
      ['Opt', { found: false, source: 'unknown', name: 'Opt', printings: [], failure: 'rateLimited' }],
    ]));
    render(<ImportDeckDialog open onClose={() => {}} onImport={() => {}} />);
    fireEvent.change(screen.getByLabelText('ImportDeckDialog.decklist'), { target: { value: '1 Sol Ring\n1 Opt' } });
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.next' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('DeckImport.lookup.rateLimited');
    expect(screen.getByText('ImportDeckDialog.review.unchecked')).toBeInTheDocument();
    expect(screen.getByText('ImportDeckDialog.review.notChecked')).toBeInTheDocument();
    expect(screen.queryByText('ImportDeckDialog.review.unknown')).toBeNull();
    expect(screen.queryByText('ImportDeckDialog.review.missing')).toBeNull();
    expect(screen.getByRole('button', { name: 'ImportDeckDialog.importCards' })).toBeEnabled();

    vi.mocked(lookupCards).mockResolvedValueOnce(new Map([['Opt', found('Opt')]]));
    fireEvent.click(screen.getByRole('button', { name: 'Decks.retry' }));
    await waitFor(() => expect(screen.queryByText('ImportDeckDialog.review.notChecked')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(vi.mocked(lookupCards).mock.calls[1][0]).toEqual([{ name: 'Opt' }]);
  });

  it('says when only a printing could not be checked, and a retry clears that', async () => {
    const bolt: LookupResult = { found: true, source: 'dexie', name: 'Lightning Bolt', printings: [{ set: 'M11' }] };
    vi.mocked(lookupCards).mockReset().mockResolvedValueOnce(new Map([['Lightning Bolt', { ...bolt, printingFailure: 'failed' }]]));
    const onImport = vi.fn((_xml: string, _colors: string) => false);
    render(<ImportDeckDialog open onClose={() => {}} onImport={onImport} />);
    fireEvent.change(screen.getByLabelText('ImportDeckDialog.decklist'), { target: { value: '4 Lightning Bolt (LEA) 161' } });
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.next' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('DeckImport.lookup.failed');
    expect(screen.getByText('DeckImport.lookup.printingsNotChecked')).toBeInTheDocument();
    expect(screen.getByText('DeckImport.lookup.printingNotChecked')).toBeInTheDocument();
    expect(screen.queryByText('ImportDeckDialog.review.notChecked')).toBeNull();
    expect(screen.queryByText('ImportDeckDialog.review.unchecked')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.importCards' }));
    expect(parseCod(onImport.mock.calls[0][0]).cards[0]).toMatchObject({ set: 'LEA', collectorNumber: '161' });

    vi.mocked(lookupCards).mockResolvedValueOnce(new Map([['Lightning Bolt', bolt]]));
    fireEvent.click(screen.getByRole('button', { name: 'Decks.retry' }));
    await waitFor(() => expect(screen.queryByText('DeckImport.lookup.printingNotChecked')).toBeNull());
    expect(screen.queryByText('DeckImport.lookup.failed')).toBeNull();
  });

  it('blocks submission during review and keeps the pasted list available to copy', async () => {
    vi.mocked(lookupCards).mockResolvedValue(new Map());
    const props = { open: true, onClose: vi.fn(), onImport: vi.fn() };
    const view = render(<ImportDeckDialog {...props} />);
    fireEvent.change(screen.getByLabelText('ImportDeckDialog.decklist'), { target: { value: '1 Sol Ring' } });
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.next' }));
    const submit = await screen.findByRole('button', { name: 'ImportDeckDialog.importCards' });
    view.rerender(<ImportDeckDialog {...props} blockedReason="Decks.folderPathAmbiguous" />);
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect(props.onImport).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Common.action.back' }));
    expect(screen.getByLabelText('ImportDeckDialog.decklist')).toHaveValue('1 Sol Ring');
  });

  it('opens a .cod file into the review and imports it with its own name, format and metadata', async () => {
    vi.mocked(lookupCards).mockResolvedValue(new Map());
    const onImport = vi.fn((_xml: string, _colors: string) => true);
    render(<ImportDeckDialog open onClose={() => {}} onImport={onImport} />);

    fireEvent.change(fileInput(), { target: { files: [new File([COD], 'bolt.cod')] } });

    expect(await screen.findByText('bolt.cod')).toBeInTheDocument();
    expect(screen.getByText('ImportDeckDialog.review.missing')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ImportDeckDialog.importCards' }));
    await waitFor(() => expect(onImport).toHaveBeenCalledOnce());

    const deck = parseCod(onImport.mock.calls[0][0]);
    expect(deck.name).toBe('From File');
    expect(deck.format).toBe('legacy');
    expect(deck.meta.priceUsd).toBe(5);
  });

  it('reports a file that is not a deck', async () => {
    render(<ImportDeckDialog open onClose={() => {}} onImport={() => {}} />);
    fireEvent.change(fileInput(), { target: { files: [new File(['x'], 'notes.pdf')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('DeckImport.error.notDeckFile');
  });
});
