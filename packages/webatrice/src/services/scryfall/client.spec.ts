import {
  chunkForCollection,
  cleanScryfallName,
  fetchCollection,
  fetchNamedCard,
  fetchPrintings,
  fetchTokenCard,
  postCollection,
  SCRYFALL_COLLECTION_LIMIT,
  scryfallCardUrl,
  scryfallNamedUrl,
  scryfallSearchUrl,
} from './client';
import { ScryfallRateLimitError } from './scheduler';

function respond(body: unknown, ok = true, status = 200) {
  return Promise.resolve({ ok, status, json: () => Promise.resolve(body) } as Response);
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  // Skip the request pacing, which scheduler.spec.ts covers.
  vi.useFakeTimers().setTimerTickMode('nextTimerAsync');
  fetchMock = vi.fn(() => respond({}, false, 404));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('URL builders', () => {
  it('build the card, exact-name and search endpoints', () => {
    expect(scryfallCardUrl('0000-ab')).toBe('https://api.scryfall.com/cards/0000-ab');
    expect(scryfallNamedUrl('Fire // Ice')).toBe('https://api.scryfall.com/cards/named?exact=Fire%20%2F%2F%20Ice');
    expect(scryfallSearchUrl('!"Opt"', 'unique=prints')).toBe(
      'https://api.scryfall.com/cards/search?q=!%22Opt%22&unique=prints',
    );
  });

  it('strips a trailing Token suffix in either spelling', () => {
    expect(cleanScryfallName('Soldier Token ')).toBe('Soldier');
    expect(cleanScryfallName(' Soldier (Token)  ')).toBe('Soldier');
    expect(cleanScryfallName(' Soldier ')).toBe('Soldier');
    expect(cleanScryfallName('Soldier (Token)')).toBe('Soldier');
    expect(cleanScryfallName('Tokens of Value')).toBe('Tokens of Value');
  });
});

describe('chunkForCollection', () => {
  it('splits into chunks of the collection limit, in order', () => {
    const items = Array.from({ length: 151 }, (_, i) => i);
    const chunks = chunkForCollection(items);
    expect(SCRYFALL_COLLECTION_LIMIT).toBe(75);
    expect(chunks.map((c) => c.length)).toEqual([75, 75, 1]);
    expect(chunks.flat()).toEqual(items);
    expect(chunkForCollection([])).toEqual([]);
  });
});

describe('postCollection', () => {
  it('posts the identifiers as JSON, adding a signal only when given one', async () => {
    fetchMock.mockImplementation(() => respond({ data: [] }));
    const { signal } = new AbortController();

    await postCollection([{ name: 'Opt' }]);
    await postCollection([{ id: 'x' }], signal);

    expect(fetchMock.mock.calls[0]).toEqual([
      'https://api.scryfall.com/cards/collection',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"identifiers":[{"name":"Opt"}]}' },
    ]);
    expect(Object.keys(fetchMock.mock.calls[0][1])).not.toContain('signal');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ body: '{"identifiers":[{"id":"x"}]}', signal });
  });
});

describe('fetchNamedCard', () => {
  it('requests the cleaned NFC name and returns the card', async () => {
    fetchMock.mockImplementation(() => respond({ id: 'g', name: 'Goblin' }));

    await expect(fetchNamedCard('Goblin Token')).resolves.toEqual({ id: 'g', name: 'Goblin' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.scryfall.com/cards/named?exact=Goblin',
      { signal: expect.any(AbortSignal) },
    );
  });

  it('returns null only on a real miss and rejects a network failure', async () => {
    await expect(fetchNamedCard('Missing')).resolves.toBeNull();
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('offline')));
    await expect(fetchNamedCard('Missing')).rejects.toThrow('offline');
  });
});

describe('answers without usable data', () => {
  it.each([[{}], [null], [{ object: 'error' }], [{ id: 'x' }]])('rejects %j as a named card', async (body) => {
    fetchMock.mockImplementation(() => respond(body));
    await expect(fetchNamedCard('Opt')).rejects.toThrow('Scryfall answered without a card');
  });

  it.each([[{}], [null], [{ data: [] }]])('rejects %j as a token search', async (body) => {
    fetchMock.mockImplementation(() => respond(body));
    await expect(fetchTokenCard('Goblin')).rejects.toThrow('Scryfall answered');
  });

  it('finds no token on a 404 or among other cards', async () => {
    await expect(fetchTokenCard('Goblin')).resolves.toBeNull();
    fetchMock.mockImplementation(() => respond({ data: [{ id: 'x', name: 'Goblin', type_line: 'Card' }] }));
    await expect(fetchTokenCard('Goblin')).resolves.toBeNull();
  });
});

describe('fetchCollection', () => {
  it.each([{ scryfallId: 'wanted' }, { set: 'xln', collectorNumber: '65' }, { set: 'xln' }])(
    'does not substitute a different printing for a hinted miss: %j', async (hint) => {
      fetchMock.mockImplementation(() => respond({ data: [{ id: 'other', name: 'Opt', set: 'dom', collector_number: '60' }] }));
      await expect(fetchCollection([{ name: 'Opt', ...hint }])).resolves.toEqual(new Map());
    },
  );

  it.each([['Fire', 'Fire // Ice'], ['Soldier Token', 'Goblin // Soldier'], ['B\u014d', 'Bo\u0304']])(
    'matches the set-hinted name %s using NFC and either face', async (requested, name) => {
      fetchMock.mockImplementation(() => respond({ data: [
        { id: 'wrong-set', name, set: 'dom' },
        { id: 'wanted', name, set: 'mh2' },
      ] }));
      expect((await fetchCollection([{ name: requested, set: 'MH2' }])).get(requested)).toMatchObject({ id: 'wanted' });
    },
  );

  it('does not accept a different card that sits at the hinted set and number', async () => {
    const sword = { id: 'sword', name: 'Sword of War and Peace', set: '2xm', collector_number: '300' };
    fetchMock.mockImplementation(() => respond({ data: [sword] }));
    await expect(fetchCollection([{ name: 'Sol Ring', set: '2XM', collectorNumber: '300' }])).resolves.toEqual(new Map());
  });

  it('makes no request for no hints', async () => {
    await expect(fetchCollection([])).resolves.toEqual(new Map());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keys hits by the name the caller passed, by printing first, then by name or front face', async () => {
    fetchMock.mockImplementation(() => respond({
      data: [
        { id: 'a', name: 'Opt', set: 'xln', collector_number: '65' },
        { id: 'b', name: 'Fire // Ice', set: 'mh2', collector_number: '290' },
      ],
    }));

    const result = await fetchCollection([{ name: 'opt', set: 'XLN', collectorNumber: '65' }, { name: 'Fire' }, { name: 'Gone' }]);

    expect([...result]).toEqual([['opt', expect.objectContaining({ id: 'a' })], ['Fire', expect.objectContaining({ id: 'b' })]]);
  });

  it('reports the names of a thrown chunk without losing the others', async () => {
    fetchMock
      .mockImplementationOnce(() => Promise.reject(new TypeError('offline')))
      .mockImplementationOnce(() => respond({ data: [{ id: 'z', name: 'Card 75' }] }));
    const hints = Array.from({ length: 76 }, (_, i) => ({ name: `Card ${i}` }));

    const result = await fetchCollection(hints);

    expect(result.get('Card 75')).toMatchObject({ id: 'z' });
    expect(result.size).toBe(76);
    expect(hints.slice(0, 75).every(({ name }) => result.get(name) instanceof TypeError)).toBe(true);
  });

  it('keeps an answered chunk when Scryfall limits the next one', async () => {
    const hints = Array.from({ length: 76 }, (_, i) => ({ name: `Card ${i}` }));
    fetchMock.mockImplementation((_url: string, init: RequestInit) => JSON.parse(init.body as string).identifiers.length === 75
      ? respond({ data: [{ id: 'first', name: 'Card 0' }] }) : respond({}, false, 429));

    const result = await fetchCollection(hints);

    expect([...result.keys()]).toEqual(['Card 0', 'Card 75']);
    expect(result.get('Card 0')).toMatchObject({ id: 'first' });
    expect(result.get('Card 75')).toBeInstanceOf(ScryfallRateLimitError);
  });

  it.each([
    ['a server error', { data: [] }, false, 503],
    ['an answer without a card list', { object: 'error' }, true, 200],
    ['a list with an unreadable card', { data: [{}] }, true, 200],
  ])('does not read %s as a missing card', async (_case, body, ok, status) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fetchMock.mockImplementation(() => respond(body, ok, status));
    expect((await fetchCollection([{ name: 'Opt' }])).get('Opt')).toBeInstanceOf(Error);
    warn.mockRestore();
  });
});

describe('fetchPrintings', () => {
  it('searches every printing of the exact name, newest first', async () => {
    fetchMock.mockImplementation(() => respond({ data: [{ id: 'p', name: 'Say "Hi"' }], has_more: false }));

    await expect(fetchPrintings('Say "Hi" Token')).resolves.toEqual([{ id: 'p', name: 'Say "Hi"' }]);
    expect(fetchMock).toHaveBeenCalledWith(
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent('!"Say \\"Hi\\""')}&unique=prints&order=released&dir=desc`,
      { signal: expect.any(AbortSignal) },
    );
  });

  it('returns no printings only when Scryfall knows none', async () => {
    await expect(fetchPrintings('Opt')).resolves.toEqual([]);
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('offline')), 'offline'],
    ['a server error', () => respond({}, false, 500), 'Scryfall printings request failed: 500'],
    ['a rate limit', () => respond({}, false, 429), 'Scryfall request limit exceeded'],
    ['an answer without a card list', () => respond({}), 'Scryfall answered without a list of cards'],
    ['an empty list', () => respond({ data: [], has_more: false }), 'Scryfall answered a search with an empty list'],
  ])('rejects on %s', async (_case, answer, message) => {
    fetchMock.mockImplementation(answer);
    await expect(fetchPrintings('Opt')).rejects.toThrow(message);
  });

  const nextPage = 'https://api.scryfall.com/cards/search?page=2';

  it('follows every page and reports the printings so far', async () => {
    fetchMock.mockImplementation((url: string) => url === nextPage
      ? respond({ data: [{ id: 'old', name: 'Forest' }], has_more: false })
      : respond({ data: [{ id: 'new', name: 'Forest' }], has_more: true, next_page: nextPage }));
    const onProgress = vi.fn();

    expect((await fetchPrintings('Forest', undefined, onProgress)).map((card) => card.id)).toEqual(['new', 'old']);
    expect(onProgress.mock.calls).toEqual([[[{ id: 'new', name: 'Forest' }]]]);
  });

  it.each([
    ['fails', nextPage, () => respond({}, false, 500)],
    ['is gone', nextPage, () => respond({}, false, 404)],
    ['is empty', nextPage, () => respond({ data: [], has_more: false })],
    ['has no card list', nextPage, () => respond({})],
    ['has no link', undefined, undefined],
    ['is on another site', 'https://example.com/cards', undefined],
  ])('rejects after handing over the first page when the next one %s', async (_case, next, answer) => {
    fetchMock.mockImplementation((url: string) => url === next && answer
      ? answer() : respond({ data: [{ id: 'new', name: 'Forest' }], has_more: true, next_page: next }));
    const onProgress = vi.fn();
    await expect(fetchPrintings('Forest', undefined, onProgress)).rejects.toThrow();
    expect(onProgress).toHaveBeenCalledExactlyOnceWith([{ id: 'new', name: 'Forest' }]);
    expect(fetchMock).toHaveBeenCalledTimes(answer ? 2 : 1);
  });

  it.each([undefined, null, 'false', 0])('does not call the list complete when has_more is %j', async (hasMore) => {
    fetchMock.mockImplementation(() => respond({ data: [{ id: 'new', name: 'Forest' }], has_more: hasMore }));
    const onProgress = vi.fn();
    await expect(fetchPrintings('Forest', undefined, onProgress)).rejects.toThrow('no usable link');
    expect(onProgress).toHaveBeenCalledExactlyOnceWith([{ id: 'new', name: 'Forest' }]);
  });

  it('stops when a page links back to itself', async () => {
    fetchMock.mockImplementation(() => respond({ data: [{ id: 'x', name: 'Forest' }], has_more: true, next_page: nextPage }));
    await expect(fetchPrintings('Forest')).rejects.toThrow('no usable link');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
