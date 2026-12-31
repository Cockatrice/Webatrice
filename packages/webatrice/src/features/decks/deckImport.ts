import type { TFunction } from 'i18next';

import {
  hasPrinting, lookupCards, lookupLocalCards, printingKey, printingRounds, serializeCod,
  type LookupFailure, type LookupHint, type LookupResult,
} from '@app/services';
import type { DeckCategory, ParsedCard, ParsedDeck } from '@app/types';

import { deckColorIdentity } from './deckPersistence';
import { assembleDeckCard } from './hydrate';
import type { DeckCard } from './types';

export type ImportEntry = Omit<ParsedCard, 'category'> & { category: DeckCategory };

export interface ResolvedImportRow {
  entry: ImportEntry;
  lookup: LookupResult;
  hintDropped?: boolean;
}

function unknownLookup(name: string): LookupResult {
  return { found: false, source: 'unknown', name, printings: [] };
}

function hasHint(entry: ImportEntry): boolean {
  return Boolean(entry.set || entry.collectorNumber || entry.scryfallId);
}

function hintOf(entry: ImportEntry): LookupHint {
  return {
    name: entry.name,
    ...(entry.set ? { set: entry.set } : {}),
    ...(entry.collectorNumber ? { collectorNumber: entry.collectorNumber } : {}),
    ...(entry.scryfallId ? { scryfallId: entry.scryfallId } : {}),
  };
}

export interface ImportLookups {
  hinted: Map<string, LookupResult>;
  byName: Map<string, LookupResult>;
}

/** Why Scryfall gave no answer about this card, or only about the printing the deck names. */
export function unansweredLookup({ failure, printingFailure }: LookupResult): LookupFailure | undefined {
  return failure ?? printingFailure;
}

function withPrintingFailure(lookup: LookupResult, hint: LookupHint, failure: LookupFailure): LookupResult {
  return hasPrinting(lookup.printings, hint) ? lookup : { ...lookup, printingFailure: failure };
}

export async function lookupImportEntries(entries: readonly ImportEntry[]): Promise<ImportLookups> {
  const hinted = new Map<string, LookupResult>();
  let rateLimited = false;
  for (const round of printingRounds(entries.map(hintOf))) {
    const skipped = rateLimited;
    // Once Scryfall limits requests, each further round would only wait minutes for the same answer.
    const found = skipped ? await lookupLocalCards(round) : await lookupCards(round);
    for (const hint of round) {
      const lookup = found.get(hint.name) ?? unknownLookup(hint.name);
      hinted.set(printingKey(hint), !skipped ? lookup
        : lookup.found ? withPrintingFailure(lookup, hint, 'rateLimited') : { ...lookup, failure: 'rateLimited' });
      rateLimited ||= unansweredLookup(lookup) === 'rateLimited';
    }
  }
  const missedNames = new Set<string>();
  const failedNames = new Set<string>();
  for (const entry of entries) {
    const lookup = hasHint(entry) ? hinted.get(printingKey(hintOf(entry))) : undefined;
    if (lookup && !lookup.found) {
      (lookup.failure || rateLimited ? failedNames : missedNames).add(entry.name);
    }
  }
  const byName = new Map<string, LookupResult>();
  if (failedNames.size) {
    for (const [name, lookup] of await lookupLocalCards([...failedNames])) {
      byName.set(name, lookup.found ? lookup : { ...lookup, failure: rateLimited ? 'rateLimited' : 'failed' });
    }
  }
  if (missedNames.size) {
    for (const [name, lookup] of await lookupCards([...missedNames])) {
      byName.set(name, lookup);
    }
  }
  return { hinted, byName };
}

export function resolveWithLookups(entries: readonly ImportEntry[], { hinted, byName }: ImportLookups): ResolvedImportRow[] {
  return entries.map((entry) => {
    const hit = hinted.get(printingKey(hintOf(entry)));
    if (hit?.found) {
      return { entry, lookup: hit };
    }
    const named = hasHint(entry) ? byName.get(entry.name) : undefined;
    if (named?.found) {
      // Drop the printing only if Scryfall said it doesn't exist. After a failed request it may well.
      return hit?.failure ? { entry, lookup: withPrintingFailure(named, hintOf(entry), hit.failure) }
        : { entry, lookup: named, hintDropped: true };
    }
    return { entry, lookup: named?.failure ? named : hit ?? unknownLookup(entry.name) };
  });
}

export async function resolveImportEntries(entries: readonly ImportEntry[]): Promise<ResolvedImportRow[]> {
  return resolveWithLookups(entries, await lookupImportEntries(entries));
}

/** Looks up only the rows that got no answer, so a second failure can't lose cards already found. */
export async function recheckImportRows(rows: readonly ResolvedImportRow[]): Promise<ResolvedImportRow[]> {
  const lookups = await lookupImportEntries(rows.filter((row) => unansweredLookup(row.lookup)).map((row) => row.entry));
  return rows.map((row) => unansweredLookup(row.lookup) ? resolveWithLookups([row.entry], lookups)[0] : row);
}

export function importFailure(rows: readonly ResolvedImportRow[]): LookupFailure | null {
  const failures = rows.flatMap(({ lookup }) => unansweredLookup(lookup) ?? []);
  return failures.includes('rateLimited') ? 'rateLimited' : failures[0] ?? null;
}

function sourceCard({ entry, hintDropped }: ResolvedImportRow): ParsedCard {
  return hintDropped
    ? { name: entry.name, quantity: entry.quantity, category: entry.category, isCommander: entry.isCommander, zonePath: entry.zonePath }
    : entry;
}

function rowCard(row: ResolvedImportRow): DeckCard {
  return assembleDeckCard(sourceCard(row), row.lookup);
}

export function resolvedImportColorIdentity(rows: readonly ResolvedImportRow[]): string {
  return deckColorIdentity(rows.map(rowCard));
}

/** `matched` includes the cards in `uncheckedPrintings`, which are known apart from the printing the deck names. */
export function countResolvedRows(
  rows: readonly ResolvedImportRow[],
): { matched: number; missing: number; unchecked: number; uncheckedPrintings: number } {
  let matched = 0;
  let uncheckedPrintings = 0;
  let missing = 0;
  let unchecked = 0;
  for (const r of rows) {
    if (r.lookup.found) {
      matched += r.entry.quantity;
      uncheckedPrintings += r.lookup.printingFailure ? r.entry.quantity : 0;
    } else if (r.lookup.failure) {
      unchecked += r.entry.quantity;
    } else {
      missing += r.entry.quantity;
    }
  }
  return { matched, missing, unchecked, uncheckedPrintings };
}

export function buildImportedDeckCod(
  deck: ParsedDeck,
  rows: readonly ResolvedImportRow[],
  { name, format, t }: { name: string; format: string; t: TFunction },
): string {
  return serializeCod({
    name: name.trim() || deck.name || t('DeckImport.defaultName'),
    meta: deck.meta,
    cards: rows.map(sourceCard),
    format: format.trim().toLowerCase(),
    bannerCard: deck.bannerCard,
    bannerCardProviderId: deck.bannerCardProviderId,
    lastLoadedTimestamp: deck.lastLoadedTimestamp,
    playmatXml: deck.playmatXml,
    sideboardPlansXml: deck.sideboardPlansXml,
    extraZonesXml: deck.extraZonesXml,
    tagsXml: deck.tagsXml,
  });
}

export function summarizeImportRows(rows: readonly ResolvedImportRow[]): { total: number; main: number; sideboard: number } {
  let main = 0;
  let sideboard = 0;
  for (const { entry } of rows) {
    if (entry.category === 'sideboard') {
      sideboard += entry.quantity;
    } else {
      main += entry.quantity;
    }
  }
  return { total: main + sideboard, main, sideboard };
}
