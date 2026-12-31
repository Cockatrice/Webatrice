import { isCancellation, scheduleScryfallRequest, throwIfAborted } from './scheduler';
import { createSharedRequestPool } from './sharedRequests';
import type { ScryfallCard, ScryfallCardHint, ScryfallIdentifier } from './types';

export const SCRYFALL_API = 'https://api.scryfall.com';
export const SCRYFALL_COLLECTION_URL = `${SCRYFALL_API}/cards/collection`;
export const SCRYFALL_COLLECTION_LIMIT = 75;
export const SCRYFALL_NAMED_RETRY_CAP = 50;

const TOKEN_SUFFIX_RE = /\s*\(?\bToken\b\)?\s*$/i;

interface PrintingsPage {
  cards: ScryfallCard[];
  /** False only when Scryfall says this is the last page. */
  hasMore: boolean;
  nextPage?: string;
}

const shareCard = createSharedRequestPool<ScryfallCard | null>();
const sharePrintingsPage = createSharedRequestPool<PrintingsPage | null>();

export function cleanScryfallName(name: string): string {
  return name.trim().replace(TOKEN_SUFFIX_RE, '').trim();
}

function normalizedName(name: string): string {
  return cleanScryfallName(name).normalize('NFC').trim();
}

function cardKey(hint: ScryfallCardHint): string {
  if (hint.scryfallId) {
    return JSON.stringify(['id', hint.scryfallId]);
  }
  return JSON.stringify([normalizedName(hint.name).toLowerCase(), hint.set?.toLowerCase() ?? '', hint.collectorNumber ?? '']);
}

export function chunkForCollection<T>(items: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += SCRYFALL_COLLECTION_LIMIT) {
    chunks.push(items.slice(i, i + SCRYFALL_COLLECTION_LIMIT));
  }
  return chunks;
}

export function scryfallCardUrl(scryfallId: string): string {
  return `${SCRYFALL_API}/cards/${encodeURIComponent(scryfallId)}`;
}

export function scryfallNamedUrl(exactName: string): string {
  return `${SCRYFALL_API}/cards/named?exact=${encodeURIComponent(exactName)}`;
}

export function scryfallSearchUrl(q: string, params: string): string {
  return `${SCRYFALL_API}/cards/search?q=${encodeURIComponent(q)}&${params}`;
}

export function postCollection(identifiers: readonly ScryfallIdentifier[], signal?: AbortSignal): Promise<Response> {
  return scheduleScryfallRequest(SCRYFALL_COLLECTION_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifiers }),
    ...(signal ? { signal } : {}),
  });
}

function cardList(body: unknown): ScryfallCard[] {
  const data = (body as { data?: ScryfallCard[] } | null)?.data;
  if (!Array.isArray(data)) {
    throw new Error('Scryfall answered without a list of cards');
  }
  return data;
}

// A search without matches answers 404, so an empty list is a broken answer, too.
function searchMatches(body: unknown): ScryfallCard[] {
  const cards = cardList(body);
  if (!cards.length) {
    throw new Error('Scryfall answered a search with an empty list');
  }
  return cards;
}

async function fetchCard(url: string, signal: AbortSignal): Promise<ScryfallCard | null> {
  const response = await scheduleScryfallRequest(url, { signal });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Scryfall card request failed: ${response.status}`);
  }
  const card = await response.json() as Partial<ScryfallCard> | null;
  if (!card?.id || !card.name) {
    throw new Error('Scryfall answered without a card');
  }
  return card as ScryfallCard;
}

export function fetchNamedCard(name: string, signal?: AbortSignal): Promise<ScryfallCard | null> {
  return shareCard(cardKey({ name }), (sharedSignal) => fetchCard(scryfallNamedUrl(normalizedName(name)), sharedSignal), signal);
}

export function fetchCardById(id: string, signal?: AbortSignal): Promise<ScryfallCard | null> {
  return shareCard(cardKey({ name: '', scryfallId: id }), (sharedSignal) => fetchCard(scryfallCardUrl(id), sharedSignal), signal);
}

interface PendingCard {
  hint: ScryfallCardHint;
  signal: AbortSignal;
  resolve: (card: ScryfallCard | null) => void;
  reject: (error: unknown) => void;
}

function identifier(hint: ScryfallCardHint): ScryfallIdentifier {
  if (hint.scryfallId) {
    return { id: hint.scryfallId };
  }
  if (hint.set && hint.collectorNumber) {
    return { set: hint.set.toLowerCase(), collector_number: hint.collectorNumber };
  }
  return { name: normalizedName(hint.name), ...(hint.set ? { set: hint.set.toLowerCase() } : {}) };
}

async function fetchChunk(chunk: PendingCard[]): Promise<void> {
  const controller = new AbortController();
  const abortIfUnused = () => {
    if (chunk.every((item) => item.signal.aborted)) {
      controller.abort();
    }
  };
  for (const item of chunk) {
    item.signal.addEventListener('abort', abortIfUnused);
  }
  abortIfUnused();
  try {
    const response = await postCollection(chunk.map(({ hint }) => identifier(hint)), controller.signal);
    if (!response.ok) {
      console.warn(`Scryfall /cards/collection returned ${response.status} for ${chunk.length} identifiers`);
      throw new Error(`Scryfall collection request failed: ${response.status}`);
    }
    const cards = cardList(await response.json());
    for (const { hint, resolve } of chunk) {
      const matchesName = (card: ScryfallCard) => {
        const name = card.name.normalize('NFC').toLowerCase();
        const requested = normalizedName(hint.name).toLowerCase();
        return name === requested || name.split(' // ').includes(requested);
      };
      const exact = hint.scryfallId ? cards.find((card) => card.id === hint.scryfallId)
        : hint.set ? cards.find((card) => card.set?.toLowerCase() === hint.set!.toLowerCase()
          && (!hint.collectorNumber || card.collector_number === hint.collectorNumber)
          && matchesName(card)) : undefined;
      const byName = hint.scryfallId || hint.set ? undefined : cards.find(matchesName);
      resolve(exact ?? byName ?? null);
    }
  } catch (error) {
    for (const item of chunk) {
      item.reject(error);
    }
  } finally {
    for (const item of chunk) {
      item.signal.removeEventListener('abort', abortIfUnused);
    }
  }
}

/**
 * Look cards up in batches. The map has the card for each name Scryfall found and an Error for each name
 * whose request failed. A name that is absent got an answer: Scryfall has no such card or printing.
 */
export async function fetchCollection(
  hints: readonly ScryfallCardHint[], signal?: AbortSignal,
): Promise<Map<string, ScryfallCard | Error>> {
  throwIfAborted(signal);
  const pending: PendingCard[] = [];
  const results = hints.map((hint) => shareCard(cardKey(hint), (sharedSignal) => new Promise((resolve, reject) => {
    pending.push({ hint, signal: sharedSignal, resolve, reject });
  }), signal));
  for (const chunk of chunkForCollection(pending)) {
    void fetchChunk(chunk);
  }
  const cards = await Promise.all(results.map((result) => result.catch((error: unknown) => {
    if (isCancellation(error)) {
      throw error;
    }
    return error instanceof Error ? error : new Error(String(error));
  })));
  return new Map(cards.flatMap((card, i) => card ? [[hints[i].name, card] as const] : []));
}

async function fetchPrintingsPage(url: string, signal: AbortSignal): Promise<PrintingsPage | null> {
  const response = await scheduleScryfallRequest(url, { signal });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Scryfall printings request failed: ${response.status}`);
  }
  const body = await response.json() as { has_more?: boolean; next_page?: string };
  return { cards: searchMatches(body), hasMore: body.has_more !== false, nextPage: body.next_page };
}

/**
 * Every printing of a card, newest first. Scryfall sends up to 175 at a time, so `onProgress` gets the
 * printings so far whenever more are coming. A failed page rejects, and what `onProgress` received stays valid.
 */
export async function fetchPrintings(
  name: string, signal?: AbortSignal, onProgress?: (cards: ScryfallCard[]) => void,
): Promise<ScryfallCard[]> {
  const q = `!"${normalizedName(name).replace(/"/g, '\\"')}"`;
  let next = scryfallSearchUrl(q, 'unique=prints&order=released&dir=desc');
  const visited = new Set<string>();
  const cards: ScryfallCard[] = [];
  for (;;) {
    const url = next;
    visited.add(url);
    const page = await sharePrintingsPage(url, (sharedSignal) => fetchPrintingsPage(url, sharedSignal), signal);
    if (!page) {
      if (cards.length) {
        throw new Error('Scryfall lost a page of printings');
      }
      return cards;
    }
    cards.push(...page.cards);
    if (!page.hasMore) {
      return cards;
    }
    onProgress?.([...cards]);
    if (typeof page.nextPage !== 'string' || !page.nextPage.startsWith(`${SCRYFALL_API}/`) || visited.has(page.nextPage)) {
      throw new Error('Scryfall gave no usable link to the next page of printings');
    }
    next = page.nextPage;
  }
}

export function fetchTokenCard(name: string, signal?: AbortSignal): Promise<ScryfallCard | null> {
  const cleaned = normalizedName(name);
  const q = `t:token !"${cleaned.replace(/"/g, '\\"')}"`;
  return shareCard(`token:${cleaned.toLowerCase()}`, async (sharedSignal) => {
    const response = await scheduleScryfallRequest(scryfallSearchUrl(q, 'include_extras=true'), { signal: sharedSignal });
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`Scryfall token search failed: ${response.status}`);
    }
    const cards = searchMatches(await response.json());
    const matches = (value: string) => normalizedName(value).toLowerCase() === cleaned.toLowerCase();
    return cards.find((card) => /\bToken\b/i.test(card.type_line ?? '')
      && (matches(card.name) || card.card_faces?.some((face) => face.name && matches(face.name)))) ?? null;
  }, signal);
}
