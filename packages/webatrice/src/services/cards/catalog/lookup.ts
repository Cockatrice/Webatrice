import { cardOverride, currentCardDataPreferences, type CardDataPreferences } from '../../cardDatabase';
import { fetchCollection, fetchNamedCard, fetchPrintings, SCRYFALL_NAMED_RETRY_CAP } from '../../scryfall/client';
import { isCancellation, ScryfallRateLimitError, throwIfAborted } from '../../scryfall/scheduler';
import { bulkGetFromDexie, dexieToLookup, getFromDexie } from './dexieCardMapper';
import {
  bulkGetFromScryfallCache,
  bulkPutScryfallCache,
  getFromScryfallCache,
  isScryfallCacheFresh,
  matchesHint,
  putScryfallCache,
} from './scryfallCache';
import type { ScryfallCard } from '../../scryfall/types';
import { scryfallToLookup } from './scryfallCardMapper';
import type { LookupFailure, LookupHint, LookupInput, LookupResult, PrintingSummary, RelatedCardRef } from './types';

export function scryfallFailure(error: unknown): LookupFailure {
  return error instanceof ScryfallRateLimitError ? 'rateLimited' : 'failed';
}

async function fetchForLookup<T>(request: Promise<T>): Promise<{ value?: T; failure?: LookupFailure }> {
  try {
    return { value: await request };
  } catch (error) {
    if (isCancellation(error)) {
      throw error;
    }
    return { failure: scryfallFailure(error) };
  }
}

function withFailure(result: LookupResult, failure: LookupFailure | undefined): LookupResult {
  return failure && !result.found ? { ...result, failure } : result;
}

/**
 * Look up a single card by name. Merges Dexie cards.xml data (if we
 * have the card) with Scryfall data (from persistent cache, else
 * network fetch). Falls back to `{ found: false, source: 'unknown',
 * ... }` if neither source knows the card. Names should be exact
 * (case-insensitive match handled internally by Dexie's primary key
 * / Scryfall's exact endpoint).
 */
export async function lookupCard(name: string, signal?: AbortSignal): Promise<LookupResult> {
  throwIfAborted(signal);
  const [xmlHit, scryfallCached, preferences] = await Promise.all([
    getFromDexie(name),
    getFromScryfallCache(name),
    readCardDataPreferences(),
  ]);
  throwIfAborted(signal);
  const xmlLookup = xmlHit ? dexieToLookup(xmlHit, preferences) : undefined;

  let scryfallLookup = scryfallCached;
  let notFound = false;
  let failure: LookupFailure | undefined;
  if (!scryfallLookup || !isScryfallCacheFresh(scryfallLookup)) {
    const answer = await fetchForLookup(fetchNamedCard(name, signal));
    const fetched = answer.value;
    failure = answer.failure;
    notFound = fetched === null;
    if (fetched) {
      scryfallLookup = { ...scryfallToLookup(fetched), fetchedAt: Date.now() };
      // Write-through to the persistent cache. Fire-and-forget —
      // a stalled Dexie write shouldn't hold up the caller.
      void putScryfallCache(scryfallLookup);
      if (scryfallLookup.name !== name) {
        void putScryfallCache({ ...scryfallLookup, name });
      }
    }
  }

  const result = withFailure(mergeLookup(name, xmlLookup, scryfallLookup), failure);
  if (notFound && !result.found) {
    result.notFound = true;
  }
  const pins = await resolvePins([result], [scryfallCached, scryfallLookup], preferences, signal);
  return applyPin(result, pins.get(result.name));
}

/**
 * Session-scoped memo for `lookupCards`. Cleared on page reload but
 * survives every dialog open in between. Keyed by exact input name.
 * Only successful lookups (source !== 'unknown') are stored so a
 * transient network failure doesn't stick.
 *
 * Motivation: even with the persistent Dexie scryfallCache, checking
 * Dexie once per repeated call still costs an IndexedDB roundtrip.
 * In-memory cache is O(1) for the hot repeat-lookup case (multiple
 * dialogs opened in a session referencing the same names).
 */
const sessionCache = new Map<string, LookupResult>();
const hydrationOnlyResults = new WeakSet<LookupResult>();
/** When Scryfall last failed to add to a local card. Without this the session would never ask again. */
const failedRefreshes = new WeakMap<LookupResult, number>();
const FAILED_REFRESH_RETRY_MS = 60_000;

function canReuse(cached: LookupResult): boolean {
  if (hydrationOnlyResults.has(cached)) {
    return false;
  }
  if (cached.source === 'dexie' && cached.fetchedAt === undefined) {
    const failedAt = failedRefreshes.get(cached);
    return failedAt === undefined || Date.now() - failedAt < FAILED_REFRESH_RETRY_MS;
  }
  return isScryfallCacheFresh(cached);
}

let sessionCachePreferences: CardDataPreferences | undefined;

async function readCardDataPreferences(): Promise<CardDataPreferences | undefined> {
  try {
    const preferences = await currentCardDataPreferences();
    if (preferences !== sessionCachePreferences) {
      sessionCache.clear();
      sessionCachePreferences = preferences;
    }
    return preferences;
  } catch {
    return undefined;
  }
}

export async function lookupCardsCached(
  names: string[], signal?: AbortSignal, allowStale = false,
): Promise<Map<string, LookupResult>> {
  throwIfAborted(signal);
  const out = new Map<string, LookupResult>();
  const missing: string[] = [];
  const preferences = await readCardDataPreferences();
  throwIfAborted(signal);
  for (const name of names) {
    const cached = sessionCache.get(name);
    if (cached && (allowStale || canReuse(cached))) {
      out.set(name, cached);
    } else {
      missing.push(name);
    }
  }
  if (missing.length === 0) {
    return out;
  }
  const { lookups: fresh, failures } = await lookupBatch(missing, signal);
  const canRemember = preferences === await readCardDataPreferences();
  for (const [name, result] of fresh) {
    out.set(name, result);
    if (canRemember && result.source !== 'unknown') {
      sessionCache.set(name, result);
      if (failures.has(name)) {
        failedRefreshes.set(result, Date.now());
      }
    }
  }
  return out;
}

/**
 * Batch version: parallel Dexie `bulkGet` on both tables, then
 * Scryfall `/cards/collection` (POST, 75 identifiers per request)
 * for any name we don't already have Scryfall data for. Returns a
 * Map keyed by input name for O(1) lookups by the caller.
 *
 * The batched Scryfall path is what makes hydrating an imported .cod
 * on a fresh Dexie DB take 1–2 network round-trips instead of one per
 * card. `/cards/named?exact=` (used by the single-card `lookupCard`)
 * is intentionally reserved for the one-off "add card by name" flow
 * where the caller has exactly one name.
 */
export async function lookupCards(
  input: LookupInput[],
  signal?: AbortSignal,
): Promise<Map<string, LookupResult>> {
  return (await lookupBatch(input, signal)).lookups;
}

interface LookupBatch {
  lookups: Map<string, LookupResult>;
  /** Names whose Scryfall request failed, including those with usable local data. */
  failures: Map<string, LookupFailure>;
}

function uniqueByName(input: readonly LookupInput[]): LookupHint[] {
  // Normalize to `LookupHint`, deduped by name (first hint wins if a
  // caller passes the same name twice with conflicting printing
  // hints — arbitrary but stable). Returned Map is keyed by name so
  // callers can still `.get(name)` regardless of whether they passed
  // strings or hints.
  const uniqueHints = new Map<string, LookupHint>();
  for (const item of input) {
    const hint = typeof item === 'string' ? { name: item } : item;
    if (hint.name && !uniqueHints.has(hint.name)) {
      uniqueHints.set(hint.name, hint);
    }
  }
  return Array.from(uniqueHints.values());
}

async function lookupBatch(input: LookupInput[], signal?: AbortSignal): Promise<LookupBatch> {
  throwIfAborted(signal);
  const out = new Map<string, LookupResult>();
  const hints = uniqueByName(input);
  if (hints.length === 0) {
    return { lookups: out, failures: new Map() };
  }

  const local = await readLocalLookups(hints, signal);

  // Names we still need to fetch from Scryfall. Any name without a
  // scryfallCache hit — regardless of whether cards.xml has it —
  // because we want Scryfall's `all_parts` list for the related-
  // tokens menu.
  const needScryfall = hints.filter((hint) => local.get(printingKey(hint))!.needsRefresh);
  const { lookups: fetched, failures } = await fetchLookupBatch(needScryfall, signal);
  for (const hint of hints) {
    const entry = local.get(printingKey(hint))!;
    const refreshed = fetched.get(hint.name);
    out.set(hint.name, refreshed?.notFound && entry.lookup.found ? entry.lookup
      : refreshed ? applyPin(mergeHintedPrintingLookup(hint, entry.xml, refreshed), entry.pin)
        : withFailure(entry.matchedLookup, failures.get(hint.name)));
  }

  const lookups = await completePins(out, signal);
  for (const hint of hints) {
    const failure = failures.get(hint.name);
    const lookup = lookups.get(hint.name)!;
    if (failure && lookup.found && !hasPrinting(lookup.printings, hint)) {
      lookups.set(hint.name, { ...lookup, printingFailure: failure });
    }
  }
  return { lookups, failures };
}

/** Whether these printings include the one asked for. A hint that names no printing is always met. */
export function hasPrinting(printings: PrintingSummary[], hint: LookupHint): boolean {
  if (matchesHint(printings, hint)) {
    return true;
  }
  // Card database files can leave out Scryfall ids. The set and number still name one printing.
  const { set, collectorNumber } = hint;
  return Boolean(set && collectorNumber)
    && matchesHint(printings.filter((printing) => !printing.scryfallId), { set, collectorNumber });
}

/** What the card database and the cache know, however old, without asking Scryfall. For use after it has failed. */
export async function lookupLocalCards(input: LookupInput[], signal?: AbortSignal): Promise<Map<string, LookupResult>> {
  const hints = uniqueByName(input);
  const local = await readLocalLookups(hints, signal);
  return new Map(hints.map((hint) => [hint.name, local.get(printingKey(hint))!.lookup]));
}

export function printingKey(hint: LookupHint): string {
  return JSON.stringify([hint.name, hint.set?.toLowerCase() ?? '', hint.collectorNumber ?? '', hint.scryfallId ?? '']);
}

export function printingRounds(hints: readonly LookupHint[]): LookupHint[][] {
  const rounds: LookupHint[][] = [];
  const seen = new Set<string>();
  for (const hint of hints) {
    const key = printingKey(hint);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const round = rounds.find((r) => !r.some((other) => other.name === hint.name));
    if (round) {
      round.push(hint);
    } else {
      rounds.push([hint]);
    }
  }
  return rounds;
}

/**
 * Return every Scryfall printing for `name` (exact match), sorted
 * newest-first. Used by the printings picker — Dexie only knows the
 * printings that were in the user's imported Cockatrice XML, which
 * for many cards is a single entry. Scryfall has the full history.
 *
 * Empty when Scryfall has none (it answers 404). Rejects when a request
 * fails, after `onProgress` has had the printings from earlier pages.
 */
export async function fetchAllPrintings(
  name: string, signal?: AbortSignal, onProgress?: (printings: PrintingSummary[]) => void,
): Promise<PrintingSummary[]> {
  const summarize = (cards: ScryfallCard[]) => cards.map((c) => ({
    name: c.name,
    set: c.set,
    collectorNumber: c.collector_number,
    scryfallId: c.id,
    imageUri:
      c.image_uris?.normal ??
      c.image_uris?.small ??
      c.card_faces?.[0]?.image_uris?.normal ??
      c.card_faces?.[0]?.image_uris?.small,
  }));
  return summarize(await fetchPrintings(name, signal, (cards) => onProgress?.(summarize(cards))));
}

// ---------- Merge ----------

/**
 * Merge Dexie cards.xml data with Scryfall data (persistent cache or
 * fresh fetch). Rules:
 *   - Base fields (typeLine, PT, manaCost, colors, cmc) prefer the
 *     XML shape — cards.xml is the user's canonical import and stays
 *     consistent with their card corpus.
 *   - `related` prefers Scryfall (only Scryfall's `all_parts` gives
 *     us the token's scryfallId for image fetches), with cards.xml
 *     count/persistent modifiers overlaid by name match.
 *   - printings prefers XML (has the user's mirror URLs); if only
 *     Scryfall is available, uses Scryfall's single printing.
 */
function mergeLookup(
  name: string,
  xml: LookupResult | undefined,
  scryfall: LookupResult | undefined,
): LookupResult {
  if (!xml && !scryfall) {
    return { found: false, source: 'unknown', name, printings: [] };
  }
  if (xml && (!scryfall || !scryfall.found)) {
    return xml;
  }
  if (!xml && scryfall) {
    return scryfall;
  }
  // Both present. Base = XML; overlay Scryfall for related list.
  const xmlRelated = xml!.related ?? [];
  const scryfallRelated = scryfall!.related ?? [];
  // Overlay: for each Scryfall entry, if cards.xml has a matching
  // name, promote its count/persistent onto the Scryfall entry.
  const xmlByName = new Map(xmlRelated.map((r) => [r.name, r]));
  const overlaid: RelatedCardRef[] = scryfallRelated.map((s) => {
    const x = xmlByName.get(s.name);
    return x
      ? { ...s, count: x.count ?? s.count, persistent: x.persistent ?? s.persistent, attach: x.attach ?? s.attach, exclude: x.exclude }
      : s;
  });
  // Any cards.xml relations Scryfall didn't surface (rare — usually
  // a cards.xml `<related>` for a card missing from Scryfall's
  // dataset) still make it in.
  const seenNames = new Set(overlaid.map((r) => r.name));
  for (const x of xmlRelated) {
    if (!seenNames.has(x.name)) {
      overlaid.push(x);
    }
  }
  return {
    ...xml!,
    source: 'dexie+scryfall',
    fetchedAt: scryfall!.fetchedAt,
    colorIdentity: xml!.colorIdentity ?? scryfall!.colorIdentity,
    related: overlaid.length > 0 ? overlaid : undefined,
    // Layout + faces only live on Scryfall records (cards.xml
    // doesn't carry them), so pull directly from that side without
    // any merging logic. Powers the "Transform into …" menu item.
    layout: scryfall!.layout,
    faces: scryfall!.faces,
    text: xml!.text ?? scryfall!.text,
    landscape: xml!.landscape || scryfall!.landscape,
    legalities: xml!.legalities ?? scryfall!.legalities,
  };
}

async function fetchLookupBatch(hints: LookupHint[], signal?: AbortSignal): Promise<LookupBatch> {
  const lookups = new Map<string, LookupResult>();
  const failures = new Map<string, LookupFailure>();
  if (hints.length === 0) {
    return { lookups, failures };
  }
  const toCache: LookupResult[] = [];
  const addHit = (name: string, card: ScryfallCard) => {
    const parsed = { ...scryfallToLookup(card), fetchedAt: Date.now() };
    lookups.set(name, parsed);
    toCache.push(parsed);
    if (parsed.name !== name) {
      toCache.push({ ...parsed, name });
    }
  };
  const addNamedAnswer = (name: string, card: ScryfallCard | null | undefined) => {
    if (card === null) {
      lookups.set(name, { found: false, notFound: true, source: 'unknown', name, printings: [] });
    } else if (card) {
      addHit(name, card);
    }
  };

  const collected = await fetchForLookup(fetchCollection(hints, signal));
  const missed: string[] = [];
  const unanswered: string[] = [];
  for (const hint of hints) {
    const hit = collected.value?.get(hint.name);
    const failure = collected.failure ?? (hit instanceof Error ? scryfallFailure(hit) : undefined);
    const nameOnly = !hint.scryfallId && !hint.set && !hint.collectorNumber;
    if (failure) {
      failures.set(hint.name, failure);
      if (nameOnly && failure !== 'rateLimited' && !collected.failure) {
        unanswered.push(hint.name);
      }
    } else if (hit && !(hit instanceof Error)) {
      addHit(hint.name, hit);
    } else if (nameOnly) {
      missed.push(hint.name);
    }
  }

  // Ask again by exact name, which matches more loosely than a batch (odd
  // Unicode variants, for example). Without it, an opponent's revealed library
  // could leave cards without a type, all grouped under "Other". Capped,
  // because hundreds of single requests would exceed Scryfall's limits.
  for (const names of [missed, unanswered]) {
    if (names.length > SCRYFALL_NAMED_RETRY_CAP) {
      console.warn(
        `Skipping per-name Scryfall retry: ${names.length} names unresolved (over ${SCRYFALL_NAMED_RETRY_CAP}-name cap).`,
      );
      names.length = 0;
    }
  }
  const answers = await Promise.all(missed.map((name) => fetchForLookup(fetchNamedCard(name, signal))));
  answers.forEach(({ value, failure }, i) => {
    addNamedAnswer(missed[i], value);
    if (failure) {
      failures.set(missed[i], failure);
    }
  });
  // The batch for these failed. Go one at a time and stop at the first
  // failure, so an offline player isn't kept waiting for every card.
  for (const [i, name] of unanswered.entries()) {
    const { value, failure } = await fetchForLookup(fetchNamedCard(name, signal));
    if (failure) {
      unanswered.slice(i).forEach((left) => failures.set(left, failure));
      break;
    }
    failures.delete(name);
    addNamedAnswer(name, value);
  }
  if (toCache.length > 0) {
    void bulkPutScryfallCache(toCache);
  }
  return { lookups, failures };
}

let lookupRevision = 0;
const lookupListeners = new Set<() => void>();

export function subscribeCardLookups(listener: () => void): () => void {
  lookupListeners.add(listener);
  return () => {
    lookupListeners.delete(listener);
  };
}

export function cardLookupRevision(): number {
  return lookupRevision;
}

function fingerprint(value: unknown): string {
  return JSON.stringify(value, (key, item: unknown) => {
    if (key === 'fetchedAt') {
      return undefined;
    }
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)));
    }
    return item;
  });
}

function rememberHydration(lookups: ReadonlyMap<string, LookupResult>, hints: readonly LookupHint[]): void {
  let changed = false;
  for (const hint of hints) {
    const lookup = lookups.get(printingKey(hint));
    if (lookup) {
      changed ||= fingerprint(sessionCache.get(hint.name)) !== fingerprint(lookup);
      sessionCache.set(hint.name, lookup);
    }
  }
  if (changed) {
    lookupRevision++;
    lookupListeners.forEach((listener) => listener());
  }
}

function mergeHintedPrintingLookup(
  hint: LookupHint, xml: LookupResult | undefined, scryfall: LookupResult | undefined,
): LookupResult {
  const result = mergeLookup(hint.name, xml, scryfall);
  if (!xml || !scryfall || !(hint.scryfallId || hint.set || hint.collectorNumber)) {
    return result;
  }
  const printings = [...xml.printings];
  for (const printing of scryfall.printings.filter((candidate) => matchesHint([candidate], hint))) {
    const index = printings.findIndex((item) => printing.scryfallId && item.scryfallId
      ? printing.scryfallId === item.scryfallId
      : printing.set?.toLowerCase() === item.set?.toLowerCase() && printing.collectorNumber === item.collectorNumber);
    if (index < 0) {
      printings.push(printing);
    } else {
      printings[index] = { ...printing, ...printings[index],
        imageUri: printings[index].imageUri ?? printing.imageUri,
        imageUris: printings[index].imageUris?.length ? printings[index].imageUris : printing.imageUris,
      };
    }
  }
  return { ...result, printings };
}

interface LocalCardLookup {
  xml: LookupResult | undefined;
  lookup: LookupResult;
  matchedLookup: LookupResult;
  needsRefresh: boolean;
  pin?: CardPin;
}

interface CardPin {
  id: string;
  card?: LookupResult;
  printing?: PrintingSummary;
}

async function resolvePins(
  cards: LookupResult[], cached: Array<LookupResult | undefined>,
  preferences: CardDataPreferences | undefined, signal?: AbortSignal, fetchMissing = true,
): Promise<Map<string, CardPin>> {
  const pins = new Map<string, CardPin>();
  const missing: LookupHint[] = [];
  for (const card of cards) {
    const id = cardOverride(preferences?.cardOverrides, card.name);
    if (!id || pins.has(card.name)) {
      continue;
    }
    const cachedCard = cached.find((entry) => entry?.name === card.name
      && entry.printings.some((printing) => printing.scryfallId === id));
    const printing = card.printings.find((entry) => entry.scryfallId === id)
      ?? cachedCard?.printings.find((entry) => entry.scryfallId === id);
    pins.set(card.name, { id, printing });
    if (!printing) {
      missing.push({ name: card.name, scryfallId: id });
    }
  }
  if (missing.length && fetchMissing) {
    const { value: fetched } = await fetchForLookup(fetchCollection(missing, signal));
    throwIfAborted(signal);
    const toCache: LookupResult[] = [];
    for (const hint of missing) {
      const hit = fetched?.get(hint.name);
      if (hit && !(hit instanceof Error) && hit.id === hint.scryfallId && hit.name === hint.name) {
        const card = { ...scryfallToLookup(hit), fetchedAt: Date.now() };
        pins.set(hint.name, { id: hit.id, card, printing: card.printings.find((printing) => printing.scryfallId === hit.id) });
        const previous = cached.find((entry) => entry?.name === card.name);
        toCache.push(previous ? { ...previous, printings: [...previous.printings, ...card.printings] } : card);
      }
    }
    await bulkPutScryfallCache(toCache);
  }
  return pins;
}

function applyPin(card: LookupResult, pin?: CardPin): LookupResult {
  if (!pin) {
    return card;
  }
  const base = !card.found && pin.card ? pin.card : card;
  const printings = pin.printing && !base.printings.some((printing) => printing.scryfallId === pin.id)
    ? [...base.printings, pin.printing] : base.printings;
  return { ...base, printings, pinnedPrintingId: pin.id };
}

async function completePins(
  lookups: Map<string, LookupResult>, signal?: AbortSignal,
): Promise<Map<string, LookupResult>> {
  const preferences = await readCardDataPreferences();
  for (const [key, card] of lookups) {
    if (card.pinnedPrintingId && card.pinnedPrintingId !== cardOverride(preferences?.cardOverrides, card.name)) {
      const unpinned = { ...card };
      delete unpinned.pinnedPrintingId;
      lookups.set(key, unpinned);
    }
  }
  const wanted = [...lookups.values()].filter((card) => cardOverride(preferences?.cardOverrides, card.name)
    && (!card.pinnedPrintingId || !card.printings.some((printing) => printing.scryfallId === card.pinnedPrintingId)));
  if (!wanted.length) {
    return lookups;
  }
  const cached = await bulkGetFromScryfallCache(wanted.map((card) => card.name));
  const pins = await resolvePins(wanted, cached, preferences, signal);
  return new Map([...lookups].map(([key, card]) => [key, applyPin(card, pins.get(card.name))]));
}

async function readLocalLookups(
  hints: readonly LookupHint[], signal?: AbortSignal,
): Promise<Map<string, LocalCardLookup>> {
  throwIfAborted(signal);
  const names = [...new Set(hints.map((hint) => hint.name))];
  const [xmlHits, cached, preferences] = await Promise.all([
    bulkGetFromDexie(names), bulkGetFromScryfallCache(names), readCardDataPreferences(),
  ]);
  throwIfAborted(signal);
  const xml = new Map(names.map((name, index) => [name, xmlHits[index] ? dexieToLookup(xmlHits[index]!, preferences) : undefined]));
  const scryfall = new Map(names.map((name, index) => [name, cached[index]]));
  const pins = await resolvePins(
    names.map((name) => mergeLookup(name, xml.get(name), scryfall.get(name))), cached, preferences, signal, false,
  );
  return new Map(hints.map((hint) => {
    const xmlLookup = xml.get(hint.name);
    const cachedLookup = scryfall.get(hint.name);
    const matching = cachedLookup && matchesHint(cachedLookup.printings, hint) ? cachedLookup : undefined;
    const pin = pins.get((xmlLookup ?? cachedLookup)?.name ?? hint.name);
    const lookup = applyPin(mergeHintedPrintingLookup(hint, xmlLookup, cachedLookup), pin);
    return [printingKey(hint), {
      xml: xmlLookup,
      lookup,
      pin,
      matchedLookup: matching ? lookup : applyPin(mergeHintedPrintingLookup(hint, xmlLookup, undefined), pin),
      needsRefresh: !matching || !isScryfallCacheFresh(matching),
    }];
  }));
}

export interface HydrationLookups {
  lookups: Map<string, LookupResult>;
  refreshed: Promise<Map<string, LookupResult>>;
}

export async function lookupCardsForHydration(input: LookupInput[], signal?: AbortSignal): Promise<HydrationLookups> {
  throwIfAborted(signal);
  const preferences = await readCardDataPreferences();
  const hints = [...new Map(input.map((item) => {
    const hint = typeof item === 'string' ? { name: item } : item;
    return [printingKey(hint), hint] as const;
  })).values()].filter((hint) => hint.name);
  const local = await readLocalLookups(hints, signal);
  const lookups = new Map<string, LookupResult>();
  const missing: LookupHint[] = [];
  const stale: LookupHint[] = [];
  for (const hint of hints) {
    const entry = local.get(printingKey(hint))!;
    lookups.set(printingKey(hint), entry.lookup);
    if (!entry.lookup.found) {
      missing.push(hint);
    } else if (entry.needsRefresh || (entry.pin && !entry.pin.printing)) {
      stale.push(hint);
    }
  }
  const fetchHints = async (wanted: LookupHint[], abort?: AbortSignal) => {
    const needsData = wanted.filter((hint) => local.get(printingKey(hint))!.needsRefresh);
    const batches = await Promise.all(printingRounds(needsData).map(async (round) => {
      const { lookups: found } = await fetchLookupBatch(round, abort);
      return round.flatMap((hint) => {
        const hit = found.get(hint.name);
        const entry = local.get(printingKey(hint))!;
        const refreshed = hit?.notFound && entry.lookup.found ? entry.lookup
          : hit && applyPin(mergeHintedPrintingLookup(hint, entry.xml, hit), entry.pin);
        return refreshed ? [[printingKey(hint), refreshed] as const] : [];
      });
    }));
    const results = new Map(batches.flat());
    for (const hint of wanted) {
      const entry = local.get(printingKey(hint))!;
      if (entry.pin && !entry.pin.printing && !results.has(printingKey(hint))) {
        results.set(printingKey(hint), entry.lookup);
      }
    }
    return completePins(results, abort);
  };
  for (const [key, lookup] of await fetchHints(missing, signal)) {
    lookups.set(key, lookup);
  }
  throwIfAborted(signal);
  for (const hint of stale) {
    hydrationOnlyResults.add(lookups.get(printingKey(hint))!);
  }
  if (preferences === await readCardDataPreferences()) {
    rememberHydration(lookups, hints);
  }
  const refreshed = fetchHints(stale).then(async (results) => {
    if (!signal?.aborted && preferences === await readCardDataPreferences()) {
      rememberHydration(results, hints);
    }
    return results;
  }).catch(() => new Map<string, LookupResult>());
  return { lookups, refreshed };
}
