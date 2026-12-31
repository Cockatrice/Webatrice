import {
  cardDatabaseService,
  cockatriceXmlParser,
  CardSourceId,
  MAX_DOWNLOAD_BYTES,
  MAX_METADATA_BYTES,
  MAX_SEASON_BYTES,
  type NewSourceInput,
  type RebuildResult,
} from '@app/services';

export const UpstreamUrl = {
  TOKENS: 'https://raw.githubusercontent.com/Cockatrice/Magic-Token/master/tokens.xml',
  SPOILERS: 'https://raw.githubusercontent.com/Cockatrice/Magic-Spoiler/files/spoiler.xml',
  SPOILER_SEASON: 'https://raw.githubusercontent.com/Cockatrice/Magic-Spoiler/files/SpoilerSeasonEnabled',
  MTGJSON_META: 'https://www.mtgjson.com/api/v5/Meta.json',
} as const;

const FETCH_TIMEOUT_MS = 60_000;

export class UpdateFetchError extends Error {
  constructor(readonly url: string, readonly status?: number, readonly problem?: 'tooLarge' | 'unreadable', options?: ErrorOptions) {
    super(problem ?? (status ? `HTTP ${status}` : 'network'), options);
    this.name = 'UpdateFetchError';
  }
}

async function readBoundedText(url: string, response: Response, maxBytes: number, signal: AbortSignal): Promise<string> {
  if (Number(response.headers.get('content-length')) > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new UpdateFetchError(url, undefined, 'tooLarge');
  }
  if (!response.body) {
    return '';
  }
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        cancel();
        throw new UpdateFetchError(url, undefined, 'tooLarge');
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join('');
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

async function fetchText(url: string, fetchImpl: typeof fetch, maxBytes: number): Promise<{ status: number; ok: boolean; text: string }> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new UpdateFetchError(url));
      controller.abort();
    }, FETCH_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      timeout,
      (async () => {
        const response = await fetchImpl(url, { cache: 'no-cache', signal: controller.signal });
        if (!response.ok) {
          void response.body?.cancel().catch(() => undefined);
          return { status: response.status, ok: false, text: '' };
        }
        const text = await readBoundedText(url, response, maxBytes, controller.signal);
        return { status: response.status, ok: true, text };
      })(),
    ]);
  } catch (error) {
    controller.abort();
    throw error instanceof UpdateFetchError ? error : new UpdateFetchError(url, undefined, undefined, { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

async function download(url: string, fetchImpl: typeof fetch, maxBytes = MAX_DOWNLOAD_BYTES): Promise<string> {
  const response = await fetchText(url, fetchImpl, maxBytes);
  if (!response.ok) {
    throw new UpdateFetchError(url, response.status);
  }
  return response.text;
}

function readDownload<T>(url: string, read: () => T): T {
  try {
    return read();
  } catch (cause) {
    throw new UpdateFetchError(url, undefined, 'unreadable', { cause });
  }
}

function parseVersionFile(text: string): { data?: { version?: unknown }; meta?: { version?: unknown } } | null {
  try {
    return JSON.parse(text);
  } catch {
    // The browser's own message quotes the download, and this reason is logged.
    throw new Error('Card version file is not valid JSON');
  }
}

// Reading the file before the database opens tells a bad download from a failure to save it.
function downloadedSource(source: Pick<NewSourceInput, 'fileName' | 'kind' | 'xml'> & { url: string }): NewSourceInput {
  return { ...source, origin: 'url', records: readDownload(source.url, () => cockatriceXmlParser.parseSource(source.xml)) };
}

export type SpoilerUpdateResult =
  | { status: 'season-ended'; removed: boolean; rebuild?: RebuildResult }
  | { status: 'up-to-date' }
  | { status: 'updated'; rebuild: RebuildResult };

export interface CardDatabaseVersionCheck {
  latestVersion: string;
  installedVersion?: string;
  updateAvailable: boolean;
}

class CardUpdateService {
  constructor(private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init)) {}

  async updateTokens(): Promise<RebuildResult> {
    const xml = await download(UpstreamUrl.TOKENS, this.fetchImpl);
    return cardDatabaseService.addSources([
      downloadedSource({ fileName: 'tokens.xml', kind: 'tokens', xml, url: UpstreamUrl.TOKENS }),
    ]);
  }

  async updateSpoilers(): Promise<SpoilerUpdateResult> {
    const season = await fetchText(UpstreamUrl.SPOILER_SEASON, this.fetchImpl, MAX_SEASON_BYTES);
    if (season.status === 404) {
      const sources = await cardDatabaseService.listSources();
      const hasSpoilers = sources.some((s) => s.id === CardSourceId.SPOILER);
      if (!hasSpoilers) {
        return { status: 'season-ended', removed: false };
      }
      return { status: 'season-ended', removed: true, rebuild: await cardDatabaseService.removeSource(CardSourceId.SPOILER) };
    }
    if (!season.ok) {
      throw new UpdateFetchError(UpstreamUrl.SPOILER_SEASON, season.status);
    }

    const xml = await download(UpstreamUrl.SPOILERS, this.fetchImpl);
    if (await cardDatabaseService.hasSourceXml(CardSourceId.SPOILER, xml)) {
      return { status: 'up-to-date' };
    }
    const rebuild = await cardDatabaseService.addSources([
      downloadedSource({ fileName: 'spoiler.xml', kind: 'spoiler', xml, url: UpstreamUrl.SPOILERS }),
    ]);
    return { status: 'updated', rebuild };
  }

  async checkCardDatabase(): Promise<CardDatabaseVersionCheck> {
    const text = await download(UpstreamUrl.MTGJSON_META, this.fetchImpl, MAX_METADATA_BYTES);
    const latestVersion = readDownload(UpstreamUrl.MTGJSON_META, () => {
      const file = parseVersionFile(text);
      const version = [file?.data?.version, file?.meta?.version]
        .find((value): value is string => typeof value === 'string' && value.trim() !== '');
      if (version === undefined) {
        throw new Error('Card version file has no version');
      }
      return version;
    });
    const sources = await cardDatabaseService.listSources();
    const installedVersion = sources.find((s) => s.kind === 'main' || s.kind === 'legacy')?.sourceVersion;
    await cardDatabaseService.recordUpdateCheck();
    return {
      latestVersion,
      installedVersion,
      updateAvailable: latestVersion !== installedVersion,
    };
  }
}

export { CardUpdateService };
export const cardUpdateService = new CardUpdateService();
