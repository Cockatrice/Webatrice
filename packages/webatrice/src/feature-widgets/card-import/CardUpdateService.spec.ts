import { ReadableStream as NodeReadableStream } from 'node:stream/web';

// These specs run without a global ReadableStream. Node's works in a Response, but its type
// accepts fewer views than the DOM's when reading into a caller's buffer.
const ReadableStream = NodeReadableStream as typeof globalThis.ReadableStream;

const hoisted = vi.hoisted(() => ({
  addSources: vi.fn(),
  removeSource: vi.fn(),
  listSources: vi.fn(),
  hasSourceXml: vi.fn(),
  recordUpdateCheck: vi.fn(),
}));

vi.mock('@app/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@app/services')>()),
  cardDatabaseService: hoisted,
}));

import { CardUpdateService, UpdateFetchError, UpstreamUrl } from './CardUpdateService';
import { MAX_DOWNLOAD_BYTES, MAX_METADATA_BYTES } from '@app/services';

const CARD_XML = '<cockatrice_carddatabase version="4"/>';
const EMPTY_RECORDS = { cards: [], sets: [], tokens: [], formats: [], info: undefined };
const rebuild = { summary: { cards: 0, sets: 0, tokens: 1, formats: 0 }, unknownSets: [], allNewSetsEnabled: false };

function respond(map: Record<string, { status?: number; body?: string }>) {
  return vi.fn<typeof fetch>((input) => {
    const entry = map[String(input)];
    if (!entry) {
      return Promise.reject(new TypeError('Failed to fetch'));
    }
    return Promise.resolve(new Response(entry.body ?? '', { status: entry.status ?? 200 }));
  });
}

describe('CardUpdateService', () => {
  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    hoisted.addSources.mockResolvedValue(rebuild);
    hoisted.removeSource.mockResolvedValue(rebuild);
    hoisted.listSources.mockResolvedValue([]);
    hoisted.hasSourceXml.mockResolvedValue(false);
  });

  it('replaces tokens.xml with the upstream download', async () => {
    const service = new CardUpdateService(respond({ [UpstreamUrl.TOKENS]: { body: CARD_XML } }));

    await expect(service.updateTokens()).resolves.toBe(rebuild);
    expect(hoisted.addSources).toHaveBeenCalledWith([
      { fileName: 'tokens.xml', kind: 'tokens', xml: CARD_XML, origin: 'url', url: UpstreamUrl.TOKENS, records: EMPTY_RECORDS },
    ]);
  });

  it('leaves the database alone when the download fails', async () => {
    const service = new CardUpdateService(respond({ [UpstreamUrl.TOKENS]: { status: 503 } }));

    await expect(service.updateTokens()).rejects.toBeInstanceOf(UpdateFetchError);
    expect(hoisted.addSources).not.toHaveBeenCalled();
  });

  it('reports offline as a network error', async () => {
    const service = new CardUpdateService(respond({}));
    await expect(service.updateTokens()).rejects.toMatchObject({ message: 'network', url: UpstreamUrl.TOKENS });
  });

  it('rejects an oversized advertised body without consuming it', async () => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('<tokens/>'));
        controller.close();
      },
      cancel,
    }), {
      headers: { 'content-length': String(MAX_DOWNLOAD_BYTES + 1) },
    });
    const service = new CardUpdateService(vi.fn().mockResolvedValue(response));
    await expect(service.updateTokens()).rejects.toMatchObject({ problem: 'tooLarge', url: UpstreamUrl.TOKENS });
    expect(cancel).toHaveBeenCalled();
    expect(hoisted.addSources).not.toHaveBeenCalled();
  });

  it.each([undefined, '1'])('bounds streamed bytes even with content-length %s', async contentLength => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_METADATA_BYTES));
        controller.enqueue(new Uint8Array(1));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
      cancel,
    }), { headers: contentLength ? { 'content-length': contentLength } : {} });
    const service = new CardUpdateService(vi.fn().mockResolvedValue(response));
    await expect(service.checkCardDatabase()).rejects.toMatchObject({ problem: 'tooLarge', url: UpstreamUrl.MTGJSON_META });
    expect(cancel).toHaveBeenCalled();
    expect(hoisted.recordUpdateCheck).not.toHaveBeenCalled();
  });

  it.each([
    'updateTokens', 'checkCardDatabase', 'updateSpoilers',
  ] as const)('times out a stalled body after headers in %s', async method => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }));
    let signal: AbortSignal | null | undefined;
    const fetchImpl = vi.fn<typeof fetch>(async (_input, init) => {
      signal = init?.signal;
      return response;
    });
    const service = new CardUpdateService(fetchImpl);
    const pending = service[method]();
    const rejected = expect(pending).rejects.toBeInstanceOf(UpdateFetchError);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(signal?.aborted).toBe(true);
    await rejected;
    expect(cancel).toHaveBeenCalled();
    expect(hoisted.addSources).not.toHaveBeenCalled();
    expect(hoisted.removeSource).not.toHaveBeenCalled();
    expect(hoisted.recordUpdateCheck).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['updateTokens', UpstreamUrl.TOKENS, '<html>Sign in to this network</html>'],
    ['updateSpoilers', UpstreamUrl.SPOILERS, '<cockatrice_carddatabase version="4">'],
    ['checkCardDatabase', UpstreamUrl.MTGJSON_META, '<html>Sign in to this network</html>'],
    ['checkCardDatabase', UpstreamUrl.MTGJSON_META, 'null'],
    ['checkCardDatabase', UpstreamUrl.MTGJSON_META, '{}'],
    ['checkCardDatabase', UpstreamUrl.MTGJSON_META, '{"data":{"version":5},"meta":{"version":" "}}'],
  ] as const)('changes nothing when %s downloads a file it cannot read from %s', async (method, url, body) => {
    const service = new CardUpdateService(respond({ [UpstreamUrl.SPOILER_SEASON]: { body: '1' }, [url]: { body } }));

    const failure = await service[method]().catch((error: unknown) => error);
    expect(failure).toMatchObject({
      problem: 'unreadable', url, cause: { message: expect.stringMatching(/^(Card version file|Cockatrice XML) /) },
    });
    expect(((failure as Error).cause as Error).message).not.toContain('<');
    expect(hoisted.addSources).not.toHaveBeenCalled();
    expect(hoisted.recordUpdateCheck).not.toHaveBeenCalled();
  });

  it('leaves a failure to save the download as it is', async () => {
    const failure = new Error('disk full');
    hoisted.addSources.mockRejectedValue(failure);
    const service = new CardUpdateService(respond({ [UpstreamUrl.TOKENS]: { body: CARD_XML } }));
    await expect(service.updateTokens()).rejects.toBe(failure);
  });

  it('clears the timeout after consuming a successful body', async () => {
    vi.useFakeTimers();
    const service = new CardUpdateService(respond({ [UpstreamUrl.TOKENS]: { body: CARD_XML } }));
    await service.updateTokens();
    expect(vi.getTimerCount()).toBe(0);
  });

  describe('updateSpoilers', () => {
    it('downloads spoiler.xml during spoiler season', async () => {
      const service = new CardUpdateService(respond({
        [UpstreamUrl.SPOILER_SEASON]: { body: '1' },
        [UpstreamUrl.SPOILERS]: { body: CARD_XML },
      }));

      await expect(service.updateSpoilers()).resolves.toEqual({ status: 'updated', rebuild });
      expect(hoisted.addSources).toHaveBeenCalledWith([
        expect.objectContaining({ fileName: 'spoiler.xml', kind: 'spoiler', xml: CARD_XML }),
      ]);
    });

    it('skips the reload when the spoilers did not change', async () => {
      hoisted.hasSourceXml.mockResolvedValue(true);
      const service = new CardUpdateService(respond({
        [UpstreamUrl.SPOILER_SEASON]: { body: '1' },
        [UpstreamUrl.SPOILERS]: { body: CARD_XML },
      }));

      await expect(service.updateSpoilers()).resolves.toEqual({ status: 'up-to-date' });
      expect(hoisted.addSources).not.toHaveBeenCalled();
    });

    it('drops spoiler.xml when the season flag is gone', async () => {
      hoisted.listSources.mockResolvedValue([{ id: 'spoiler', kind: 'spoiler' }]);
      const service = new CardUpdateService(respond({ [UpstreamUrl.SPOILER_SEASON]: { status: 404 } }));

      await expect(service.updateSpoilers()).resolves.toEqual({ status: 'season-ended', removed: true, rebuild });
      expect(hoisted.removeSource).toHaveBeenCalledWith('spoiler');
    });

    it('does nothing after the season when no spoilers are loaded', async () => {
      const service = new CardUpdateService(respond({ [UpstreamUrl.SPOILER_SEASON]: { status: 404 } }));
      await expect(service.updateSpoilers()).resolves.toEqual({ status: 'season-ended', removed: false });
      expect(hoisted.removeSource).not.toHaveBeenCalled();
    });
  });

  it.each([
    { data: { version: '5.2.2' } },
    { meta: { version: '5.2.2' } },
    { data: { version: 5 }, meta: { version: '5.2.2' } },
  ])('compares the installed cards.xml version with the MTGJSON build in %j', async (meta) => {
    hoisted.listSources.mockResolvedValue([{ id: 'main', kind: 'main', sourceVersion: '5.2.1' }]);
    const service = new CardUpdateService(respond({
      [UpstreamUrl.MTGJSON_META]: { body: JSON.stringify(meta) },
    }));

    await expect(service.checkCardDatabase()).resolves.toEqual({
      latestVersion: '5.2.2',
      installedVersion: '5.2.1',
      updateAvailable: true,
    });
    expect(hoisted.recordUpdateCheck).toHaveBeenCalled();
  });
});
