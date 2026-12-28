import type { ServerInfo_DeckStorage_Folder } from '@cockatrice/sockatrice/generated';
import type { ParsedDeck } from '@app/types';

import {
  allDeckFolderPaths, checkNewFolderName, deckFolderNameTooLong, deckMoveTarget, deckPathTooLong, decksUnderFolder,
  findDeckFolder, isUnderPublicFolder, joinDeckPath, parentDeckPath, sameFolderName,
} from '../deckFolders';
import { isDeckFileName, readDeckFile } from '../deckFiles';
import type { SourceFile } from './fileSources';

export const MAX_DECK_FILE_BYTES = 0x1fffff;
export const DEFAULT_DESTINATION = 'Imported from desktop';

const CARD_DATABASE_FILES = /^(?:cards|tokens|spoiler)\.xml$/i;

export interface ClassifiedSources {
  decks: Array<SourceFile & { folder: string[] }>;
  replays: SourceFile[];
  customSets: SourceFile[];
  cardDatabase: string[];
  otherCount: number;
}

function segmentsOf(path: string): string[] {
  return path.split('/').filter(Boolean);
}

function commonRoot(sources: readonly SourceFile[]): string | null {
  const firsts = new Set(sources.map((s) => {
    const segments = segmentsOf(s.path);
    return segments.length > 1 ? segments[0] : null;
  }));
  return firsts.size === 1 ? [...firsts][0] : null;
}

function indexOfSegment(segments: readonly string[], name: string): number {
  return segments.findIndex((segment) => segment.toLowerCase() === name);
}

export function classifySources(sources: readonly SourceFile[]): ClassifiedSources {
  const root = commonRoot(sources);
  const out: ClassifiedSources = { decks: [], replays: [], customSets: [], cardDatabase: [], otherCount: 0 };
  for (const source of sources) {
    const segments = segmentsOf(source.path);
    const fileName = segments[segments.length - 1] ?? source.file.name;
    const lower = fileName.toLowerCase();
    if (isDeckFileName(lower)) {
      const decksAt = indexOfSegment(segments.slice(0, -1), 'decks');
      const start = decksAt >= 0 ? decksAt + 1 : root ? 1 : 0;
      out.decks.push({ ...source, folder: segments.slice(start, -1) });
    } else if (lower.endsWith('.cor')) {
      out.replays.push(source);
    } else if (lower.endsWith('.xml')) {
      const inCustomSets = indexOfSegment(segments.slice(0, -1), 'customsets') >= 0;
      if (inCustomSets) {
        out.customSets.push(source);
      } else if (CARD_DATABASE_FILES.test(lower)) {
        out.cardDatabase.push(fileName);
      } else if (segments.length === 1 || (root && segments.length === 2)) {
        out.customSets.push(source);
      } else {
        out.otherCount += 1;
      }
    } else {
      out.otherCount += 1;
    }
  }
  return out;
}

export type DeckScanProblem = 'unreadable' | 'empty' | 'tooLarge';

export interface ScannedDeck {
  id: string;
  path: string;
  fileName: string;
  folder: string[];
  deck: ParsedDeck | null;
  ignored?: string[];
  problem?: DeckScanProblem;
}

export async function scanDeckSource(source: SourceFile & { folder: string[] }, id: string): Promise<ScannedDeck> {
  const base = { id, path: source.path, fileName: source.file.name, folder: source.folder };
  if (source.file.size > MAX_DECK_FILE_BYTES) {
    return { ...base, deck: null, problem: 'tooLarge' };
  }
  try {
    const { deck, ignored } = readDeckFile(source.file.name, await source.file.text());
    const withIgnored = ignored.length ? { ...base, ignored } : base;
    return deck.cards.length ? { ...withIgnored, deck } : { ...withIgnored, deck: null, problem: 'empty' };
  } catch {
    return { ...base, deck: null, problem: 'unreadable' };
  }
}

export type ConflictChoice = 'skip' | 'keepBoth';

export interface PlannedUpload {
  id: string;
  path: string;
  name: string;
  renamedFrom?: string;
  public?: true;
}

export interface PlannedFolder {
  parent: string;
  name: string;
}

export type DeckImportSkipReason = 'exists' | 'pathTooLong' | 'nameTooLong' | 'ambiguous';

export interface DeckImportPlan {
  folders: PlannedFolder[];
  uploads: PlannedUpload[];
  skipped: Array<{ id: string; reason: DeckImportSkipReason }>;
}

export function folderName(segment: string): string {
  return segment.trim().replace(/\//g, '-');
}

export function targetPathOf(destination: string, folder: readonly string[]): string {
  return [destination, ...folder].map(folderName).filter(Boolean).join('/');
}

function nameKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

function uniqueName(name: string, taken: Set<string>): string {
  for (let n = 2; ; n++) {
    const candidate = `${name} (${n})`;
    if (!taken.has(nameKey(candidate))) {
      return candidate;
    }
  }
}

export function existingNameIndex(root: ServerInfo_DeckStorage_Folder | undefined): Map<string, Set<string>> {
  const index = new Map<string, Set<string>>();
  for (const deck of decksUnderFolder(root, '')) {
    const names = index.get(deck.path) ?? new Set<string>();
    names.add(nameKey(deck.name));
    index.set(deck.path, names);
  }
  return index;
}

export function conflictsWithServer(
  scanned: ScannedDeck, destination: string, index: Map<string, Set<string>>,
): boolean {
  return Boolean(scanned.deck && index.get(targetPathOf(destination, scanned.folder))?.has(nameKey(scanned.deck.name)));
}

// The plan can outlive a local import, a paced wait or a flood retry. Check the acknowledged
// tree for the next write, including folders this import has already created.
export function canApplyDeckImportStep(
  original: ServerInfo_DeckStorage_Folder,
  current: ServerInfo_DeckStorage_Folder,
  step: PlannedFolder | PlannedUpload,
): boolean {
  const path = 'parent' in step ? step.parent : step.path;
  const target = deckMoveTarget(current, path);
  if (target === 'ambiguous' || target === 'missing' || (target === 'public') !== isUnderPublicFolder(original, path)) {
    return false;
  }
  const folder = findDeckFolder(current, path)!;
  if ('parent' in step) {
    const siblings = folder.items.filter((item) => item.folder).map((item) => item.name);
    return 'name' in checkNewFolderName(step.name, path, siblings);
  }
  return !folder.items.some((item) => item.file && nameKey(item.name) === nameKey(step.name));
}

export function planDeckImport(
  scanned: readonly ScannedDeck[],
  root: ServerInfo_DeckStorage_Folder | undefined,
  { destination, choice, selected }: { destination: string; choice: ConflictChoice; selected: ReadonlySet<string> },
): DeckImportPlan {
  const plan: DeckImportPlan = { folders: [], uploads: [], skipped: [] };
  if (!root) {
    return plan;
  }
  // Keep duplicate sibling names. Servatrice picks the first matching row, even for a different spelling.
  const siblings = new Map<string, string[]>();
  const remember = (parent: string, name: string) => {
    const children = siblings.get(parent);
    if (children) {
      children.push(name);
    } else {
      siblings.set(parent, [name]);
    }
  };
  for (const path of allDeckFolderPaths(root)) {
    if (path) {
      remember(parentDeckPath(path), path.slice(path.lastIndexOf('/') + 1));
    }
  }
  const names = existingNameIndex(root);

  for (const item of scanned) {
    if (!item.deck || !selected.has(item.id)) {
      continue;
    }
    const path = targetPathOf(destination, item.folder);
    if (deckPathTooLong(path)) {
      plan.skipped.push({ id: item.id, reason: 'pathTooLong' });
      continue;
    }
    const segments = path ? path.split('/') : [];
    if (segments.some(deckFolderNameTooLong)) {
      plan.skipped.push({ id: item.id, reason: 'nameTooLong' });
      continue;
    }
    const missing: PlannedFolder[] = [];
    let parent = '';
    for (const segment of segments) {
      const matches = siblings.get(parent)?.filter((name) => sameFolderName(name, segment)) ?? [];
      if (matches.length > 1 || (matches.length === 1 && matches[0] !== segment)) {
        break;
      }
      if (!matches.length) {
        missing.push({ parent, name: segment });
      }
      parent = joinDeckPath(parent, segment);
    }
    if (parent !== path) {
      plan.skipped.push({ id: item.id, reason: 'ambiguous' });
      continue;
    }
    const taken = names.get(path) ?? new Set<string>();
    let name = item.deck.name.trim();
    let renamedFrom: string | undefined;
    if (taken.has(nameKey(name))) {
      if (choice === 'skip') {
        plan.skipped.push({ id: item.id, reason: 'exists' });
        continue;
      }
      renamedFrom = name;
      name = uniqueName(name, taken);
    }
    taken.add(nameKey(name));
    names.set(path, taken);

    for (const folder of missing) {
      remember(folder.parent, folder.name);
      plan.folders.push(folder);
    }
    plan.uploads.push({
      id: item.id, path, name,
      ...(renamedFrom ? { renamedFrom } : {}),
      ...(isUnderPublicFolder(root, path) ? { public: true } : {}),
    });
  }
  plan.folders.sort((a, b) => joinDeckPath(a.parent, a.name).split('/').length - joinDeckPath(b.parent, b.name).split('/').length);
  return plan;
}

export function groupByFolder<T extends { folder: string[]; name: string }>(items: readonly T[]): Array<{ folder: string; decks: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = item.folder.join('/');
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  return Array.from(groups, ([folder, decks]) => ({ folder, decks: [...decks].sort((a, b) => collator.compare(a.name, b.name)) }))
    .sort((a, b) => collator.compare(a.folder, b.folder));
}

export function groupByReason<R extends string>(items: ReadonlyArray<{ name: string; reason: R }>): Array<{ reason: R; names: string[] }> {
  const groups = new Map<R, string[]>();
  for (const item of items) {
    groups.set(item.reason, [...(groups.get(item.reason) ?? []), item.name]);
  }
  return Array.from(groups, ([reason, names]) => ({ reason, names }));
}
