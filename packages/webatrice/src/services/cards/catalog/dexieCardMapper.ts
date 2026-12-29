import { ScryfallImageSize } from '@cockatrice/datatrice';

import {
  cardProperties, printingsOf, resolvePrintingImageUrls, sortBySetPreference, xmlText, type CardDataPreferences,
} from '../../cardDatabase';
import { dexieService, type Card, type CardInSet, type RelatedCard, type XmlFields } from '../../dexie';
import { getScryfallUrlById } from '../../scryfall';
import { primaryImageUri } from './imageCandidates';
import type { LookupResult, PrintingSummary, RelatedCardRef } from './types';

export async function getFromDexie(name: string): Promise<Card | undefined> {
  try {
    return (await dexieService.cards.get(name)) as Card | undefined;
  } catch {
    return undefined;
  }
}

export async function bulkGetFromDexie(names: string[]): Promise<Array<Card | undefined>> {
  try {
    return (await dexieService.cards.bulkGet(names)) as Array<Card | undefined>;
  } catch {
    return names.map(() => undefined);
  }
}

export function dexieToLookup(card: Card, preferences?: CardDataPreferences): LookupResult {
  const prop = card.prop?.value ?? {};
  const sets = preferences
    ? sortBySetPreference(printingsOf(card), (s) => s.value, preferences.setPreferences)
    : printingsOf(card);
  const printings: PrintingSummary[] = sets.map((s) => {
    const imageUris = pickImageUris(card, s, preferences);
    return {
      set: s.value || undefined,
      collectorNumber: s.num,
      scryfallId: s.uuid,
      imageUri: primaryImageUri({ imageUris }),
      imageUris,
    };
  });

  // Desktop merges both directions (CardInfo::getAllRelatedCards). Keep the
  // first reference to each name, so a forward relation wins a duplicate.
  const relatedList: RelatedCardRef[] = [];
  const seenNames = new Set<string>();
  for (const origin of ['related', 'reverse-related'] as const) {
    for (const entry of normalizeRelated(card[origin])) {
      if (typeof entry.value !== 'string' || !entry.value || seenNames.has(entry.value)) {
        continue;
      }
      seenNames.add(entry.value);
      relatedList.push({
        name: entry.value,
        count: entry.count,
        attach: entry.attach,
        persistent: entry.persistent,
        exclude: entry.exclude,
        origin,
      });
    }
  }

  return {
    found: true,
    source: 'dexie',
    name: card.name.value,
    typeLine: readStringProp(prop.type),
    manaCost: readStringProp(prop.manacost),
    cmc: readNumberProp(prop.cmc),
    colors: splitColors(readStringProp(prop.colors) ?? readStringProp(prop.coloridentity)),
    colorIdentity: splitIdentity(prop.coloridentity),
    power: readStringProp(prop.power),
    toughness: readStringProp(prop.toughness),
    ...(card.cipt?.value === '1' && { cipt: true }),
    ...readTableRow(card.tablerow),
    printings,
    related: relatedList.length > 0 ? relatedList : undefined,
    text: xmlText(card.text) || undefined,
    landscape: card.landscapeOrientation?.value === '1' || undefined,
    properties: cardProperties(card),
    legalities: readLegalities(prop),
  };
}

function readTableRow(node: unknown): { tableRow?: number } {
  const value = readStringProp(node);
  return value && /^\d+$/.test(value) ? { tableRow: Number(value) } : {};
}

function readLegalities(prop: XmlFields): Record<string, string> | undefined {
  let out: Record<string, string> | undefined;
  for (const [key, node] of Object.entries(prop)) {
    const value = xmlText(node);
    if (key.startsWith('format-') && value !== undefined) {
      out ??= {};
      out[key.slice('format-'.length)] = value;
    }
  }
  return out;
}

function pickImageUris(
  card: Card,
  printing: CardInSet,
  preferences: CardDataPreferences | undefined,
): string[] {
  const urls: string[] = [];
  if (preferences) {
    urls.push(...resolvePrintingImageUrls(card, printing, {
      templates: preferences.pictureUrlTemplates,
      setLongNames: preferences.setLongNames,
    }));
  } else {
    const direct = printing.picurl ?? printing.picURL;
    if (direct) {
      urls.push(direct);
    }
  }
  if (printing.uuid) {
    urls.push(getScryfallUrlById(printing.uuid, ScryfallImageSize.Small));
  }
  return [...new Set(urls)];
}

function normalizeRelated(field: Card['related']): RelatedCard[] {
  if (!field) {
    return [];
  }
  return Array.isArray(field) ? field : [field];
}

function readStringProp(node: unknown): string | undefined {
  if (isRecord(node) && typeof node.value === 'string') {
    const s = node.value.trim();
    return s || undefined;
  }
  return undefined;
}

function readNumberProp(node: unknown): number | undefined {
  const s = readStringProp(node);
  if (!s) {
    return undefined;
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : undefined;
}

function splitColors(raw: string | undefined): string[] | undefined {
  if (!raw) {
    return undefined;
  }
  // Cockatrice packs colors as "W" / "WU" / "WUBRG". Split on chars.
  const out = raw
    .toUpperCase()
    .split('')
    .filter((c) => c === 'W' || c === 'U' || c === 'B' || c === 'R' || c === 'G');
  return out.length ? out : undefined;
}

function splitIdentity(node: unknown): string[] | undefined {
  if (!isRecord(node) || typeof node.value !== 'string') {
    return undefined;
  }
  return splitColors(node.value) ?? [];
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}
