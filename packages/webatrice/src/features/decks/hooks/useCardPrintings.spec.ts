import { act, renderHook, waitFor } from '@testing-library/react';

import { fetchAllPrintings, lookupCard, ScryfallRateLimitError } from '@app/services';

import { emptyPriceLookup, fetchPricesForCards, type PriceLookup } from '../pricing';
import { useCardPrintings } from './useCardPrintings';

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  fetchAllPrintings: vi.fn(),
  lookupCard: vi.fn(),
}));
vi.mock('../pricing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../pricing')>()),
  fetchPricesForCards: vi.fn(),
}));

describe('useCardPrintings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads nothing without a card', () => {
    const { result } = renderHook(() => useCardPrintings(undefined));
    expect(result.current.loading).toBe(false);
    expect(fetchAllPrintings).not.toHaveBeenCalled();
  });

  it('lists every Scryfall printing, then prices the ones with an id', async () => {
    vi.mocked(fetchAllPrintings).mockResolvedValue([
      { set: 'lea', collectorNumber: '161', scryfallId: 'id-lea' },
      { set: 'm11', collectorNumber: '149' },
    ]);
    const prices = emptyPriceLookup();
    prices.byId.set('id-lea', { usd: 400, tcgplayer: null });
    vi.mocked(fetchPricesForCards).mockResolvedValue(prices);

    const { result } = renderHook(() => useCardPrintings('Lightning Bolt'));

    await waitFor(() => expect(result.current.prices.byId.get('id-lea')?.usd).toBe(400));
    expect(result.current.printings.map((p) => p.set)).toEqual(['lea', 'm11']);
    expect(result.current.loading).toBe(false);
    expect(fetchPricesForCards).toHaveBeenCalledWith([{ scryfallId: 'id-lea', name: 'Lightning Bolt' }], expect.any(Function));
  });

  it('falls back to the catalog printings when Scryfall has none', async () => {
    vi.mocked(fetchAllPrintings).mockResolvedValue([]);
    vi.mocked(lookupCard).mockResolvedValue({
      found: true, source: 'dexie', name: 'Custom', printings: [{ set: 'cus', collectorNumber: '1' }],
    });

    const { result } = renderHook(() => useCardPrintings('Custom'));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.printings).toEqual([{ set: 'cus', collectorNumber: '1' }]);
    expect(fetchPricesForCards).not.toHaveBeenCalled();
  });

  it.each([
    [new Error('boom'), 'PrintingPicker.loadFailed'],
    [new ScryfallRateLimitError(), 'PrintingPicker.rateLimited'],
  ])('explains a failure in the chosen language and logs its details: %s', async (failure, message) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(fetchAllPrintings).mockRejectedValue(failure);
    const { result } = renderHook(() => useCardPrintings('X'));
    await waitFor(() => expect(result.current.error).toBe(message));
    expect(log).toHaveBeenCalledWith(expect.any(String), failure);
    log.mockRestore();
    expect(result.current.loading).toBe(false);
  });

  it.each([
    ['a failed lookup', undefined, 'PrintingPicker.loadFailed'],
    ['a card Scryfall does not know', true, null],
  ])('tells an empty result from %s', async (_case, notFound, error) => {
    vi.mocked(fetchAllPrintings).mockResolvedValue([]);
    vi.mocked(lookupCard).mockResolvedValue({ found: false, notFound, source: 'unknown', name: 'X', printings: [] });
    const { result } = renderHook(() => useCardPrintings('X'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe(error);
    expect(result.current.printings).toEqual([]);
  });

  it('never returns the error of another card, a cleared one or an earlier attempt', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(fetchAllPrintings).mockRejectedValueOnce(new Error('boom')).mockReturnValue(new Promise(() => {}));
    const renders: Array<[string | undefined, boolean, string | null]> = [];
    const { result, rerender } = renderHook(({ name }: { name?: string }) => {
      const printings = useCardPrintings(name);
      renders.push([name, printings.loading, printings.error]);
      return printings;
    }, { initialProps: { name: 'A' } as { name?: string } });
    await waitFor(() => expect(result.current.error).toBe('PrintingPicker.loadFailed'));

    renders.length = 0;
    rerender({ name: 'B' });
    rerender({ name: undefined });
    rerender({ name: 'A' });
    expect(renders.map(([, , error]) => error)).toEqual(renders.map(() => null));
    expect(renders.filter(([name, loading]) => loading !== (name !== undefined))).toEqual([]);
    log.mockRestore();
  });

  it('ignores a lookup that fails after the card changes', async () => {
    let fail!: (error: Error) => void;
    vi.mocked(fetchAllPrintings)
      .mockReturnValueOnce(new Promise((_, reject) => {
        fail = reject;
      }))
      .mockResolvedValue([{ set: 'm11' }]);
    const { result, rerender } = renderHook(({ name }) => useCardPrintings(name), { initialProps: { name: 'A' } });
    rerender({ name: 'B' });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => fail(new Error('late')));
    expect(result.current).toMatchObject({ error: null, printings: [{ set: 'm11' }] });
  });

  it('derives the canonical name from loaded printings without a second lookup', async () => {
    vi.mocked(fetchAllPrintings).mockResolvedValue([
      { name: 'Lightning Bolt', scryfallId: 'id-lea' },
    ]);
    vi.mocked(fetchPricesForCards).mockResolvedValue(emptyPriceLookup());
    const { result } = renderHook(() => useCardPrintings('lightning bolt'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.canonicalName).toBe('Lightning Bolt');
    expect(lookupCard).not.toHaveBeenCalled();
  });

  it('aborts the abandoned lookup when the card changes', () => {
    vi.mocked(fetchAllPrintings).mockImplementation(() => new Promise(() => {}));
    const { rerender } = renderHook(({ name }) => useCardPrintings(name), {
      initialProps: { name: 'Lightning Bolt' },
    });
    const firstSignal = vi.mocked(fetchAllPrintings).mock.calls[0]?.[1];

    rerender({ name: 'Opt' });

    expect(firstSignal).toBeInstanceOf(AbortSignal);
    expect(firstSignal?.aborted).toBe(true);
    expect(fetchAllPrintings).toHaveBeenLastCalledWith('Opt', expect.any(AbortSignal));
  });

  it('ignores price progress and completion after the card changes', async () => {
    vi.mocked(fetchAllPrintings).mockResolvedValue([{ scryfallId: 'id-lea' }]);
    let progress: ((prices: PriceLookup) => void) | undefined;
    let resolve!: (prices: PriceLookup) => void;
    vi.mocked(fetchPricesForCards).mockImplementationOnce((_cards, onProgress) => {
      progress = onProgress;
      return new Promise((done) => {
        resolve = done;
      });
    });
    const { result, rerender } = renderHook(({ name }) => useCardPrintings(name), {
      initialProps: { name: 'Lightning Bolt' },
    });
    await waitFor(() => expect(fetchPricesForCards).toHaveBeenCalled());
    vi.mocked(fetchAllPrintings).mockImplementation(() => new Promise(() => {}));
    rerender({ name: 'Opt' });
    const old = emptyPriceLookup();
    old.byId.set('id-lea', { usd: 400, tcgplayer: null });

    await act(async () => {
      progress?.(old);
      resolve(old);
    });

    expect(result.current.prices.byId.size).toBe(0);
  });
});
