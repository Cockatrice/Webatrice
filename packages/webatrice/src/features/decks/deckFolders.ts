import type { ServerInfo_DeckStorage_File, ServerInfo_DeckStorage_Folder } from '@cockatrice/sockatrice/generated';

import { deckVisibility, flattenFolder, type DeckVisibility, type FlatDeck } from './deckTree';

const MAX_DECK_PATH_LENGTH = 0xff;

// Servatrice truncates paths to 255 UTF-8 bytes before lookup, which can target a different folder.
export function deckPathTooLong(path: string): boolean {
  return new TextEncoder().encode(path).byteLength > MAX_DECK_PATH_LENGTH;
}

// decklist_folders.name is VARCHAR(30) with utf8mb4. Non-strict MySQL silently truncates longer names.
export function deckFolderNameTooLong(name: string): boolean {
  return Array.from(name).length > 30;
}

export interface DeckFolderEntry {
  name: string;
  path: string;
  deckCount: number;
  directDeckCount: number;
  folderCount: number;
  visibility: DeckVisibility;
}

export interface DeckFolderView {
  path: string;
  folders: DeckFolderEntry[];
  decks: FlatDeck[];
}

export function joinDeckPath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

export function parentDeckPath(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

export function deckPathCrumbs(path: string): { name: string; path: string }[] {
  if (!path) {
    return [];
  }
  const segments = path.split('/');
  return segments.map((name, i) => ({ name, path: segments.slice(0, i + 1).join('/') }));
}

export function isUnderPublicFolder(root: ServerInfo_DeckStorage_Folder | undefined, path: string): boolean {
  if (!root) {
    return false;
  }
  let folder: ServerInfo_DeckStorage_Folder | undefined = root;
  if (folder.isPublic) {
    return true;
  }
  for (const segment of path ? path.split('/') : []) {
    folder = folder?.items.find((item) => item.folder && item.name === segment)?.folder;
    if (!folder) {
      return false;
    }
    if (folder.isPublic) {
      return true;
    }
  }
  return false;
}

export type DeckMoveTarget = 'private' | 'public' | 'ambiguous' | 'missing';

// Approximate utf8mb4_unicode_ci for known sibling collisions. Browser and database collation
// tables vary, so only the server can guarantee an unambiguous lookup across all versions.
const folderNames = new Intl.Collator('en', { sensitivity: 'base' });

// Legacy utf8mb4_unicode_ci can give different supplementary characters the
// same weight. Keep one supplementary scalar per position, distinct from U+FFFD.
const supplementary = /[\u{10000}-\u{10FFFF}]/gu;

export function sameFolderName(left: string, right: string): boolean {
  const a = left.trimEnd();
  const b = right.trimEnd();
  if (folderNames.compare(a, b) === 0) {
    return true;
  }
  const legacyA = a.replace(supplementary, '\u{1F600}');
  const legacyB = b.replace(supplementary, '\u{1F600}');
  return (legacyA !== a || legacyB !== b) && folderNames.compare(legacyA, legacyB) === 0;
}

export function deckMoveTarget(root: ServerInfo_DeckStorage_Folder | undefined, path: string): DeckMoveTarget {
  if (deckPathTooLong(path)) {
    return 'ambiguous';
  }
  if (!root) {
    return 'missing';
  }
  let folder = root;
  let isPublic = folder.isPublic;
  for (const name of path ? path.split('/') : []) {
    const matches = folder.items.filter((item) => item.folder && sameFolderName(item.name, name));
    if (matches.length > 1) {
      return 'ambiguous';
    }
    const match = matches[0];
    if (!name || !match?.folder || match.name !== name) {
      return 'missing';
    }
    folder = match.folder;
    isPublic ||= folder.isPublic;
  }
  return isPublic ? 'public' : 'private';
}

export const DECK_PATH_ERROR_KEYS = {
  tooLong: 'Decks.folderPathTooLong',
  ambiguous: 'Decks.folderPathAmbiguous',
  unavailable: 'Decks.folderUnavailable',
} as const;

export function deckPathError(root: ServerInfo_DeckStorage_Folder | undefined, path: string) {
  const target = deckMoveTarget(root, path);
  if (target === 'ambiguous') {
    return deckPathTooLong(path) ? 'tooLong' : 'ambiguous';
  }
  return root && target === 'missing' ? 'unavailable' : null;
}

export function findDeckFolder(
  root: ServerInfo_DeckStorage_Folder | undefined,
  path: string,
): ServerInfo_DeckStorage_Folder | undefined {
  if (!root || !path) {
    return root;
  }
  let folder: ServerInfo_DeckStorage_Folder | undefined = root;
  for (const segment of path.split('/')) {
    folder = folder?.items.find((item) => item.folder && item.name === segment)?.folder;
    if (!folder) {
      return undefined;
    }
  }
  return folder;
}

function countFolders(folder: ServerInfo_DeckStorage_Folder): number {
  return folder.items.reduce((sum, item) => sum + (item.folder ? 1 + countFolders(item.folder) : 0), 0);
}

export function listDeckFolder(root: ServerInfo_DeckStorage_Folder | undefined, path: string): DeckFolderView {
  const folder = findDeckFolder(root, path);
  const shownPath = folder ? path : '';
  const shown = folder ?? root;
  if (!shown) {
    return { path: '', folders: [], decks: [] };
  }
  const inherited = isUnderPublicFolder(root, shownPath);
  const folders: DeckFolderEntry[] = shown.items
    .filter((item) => item.folder)
    .map((item) => {
      const childPath = joinDeckPath(shownPath, item.name);
      return {
        name: item.name,
        path: childPath,
        deckCount: flattenFolder(item.folder!, childPath).length,
        directDeckCount: item.folder!.items.filter((child) => !child.folder).length,
        folderCount: countFolders(item.folder!),
        visibility: deckVisibility(item.folder!.isPublic, inherited),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const decks = flattenFolder({ ...shown, items: shown.items.filter((item) => !item.folder) }, shownPath, inherited)
    .sort((a, b) => b.creationTime - a.creationTime);
  return { path: shownPath, folders, decks };
}

export function deckFolderEntry(root: ServerInfo_DeckStorage_Folder | undefined, path: string): DeckFolderEntry | null {
  if (!path) {
    return null;
  }
  return listDeckFolder(root, parentDeckPath(path)).folders.find((entry) => entry.path === path) ?? null;
}

export function decksUnderFolder(root: ServerInfo_DeckStorage_Folder | undefined, path: string): FlatDeck[] {
  const folder = findDeckFolder(root, path);
  return folder ? flattenFolder(folder, path, isUnderPublicFolder(root, parentDeckPath(path))) : [];
}

export interface PublicDeckEntry {
  id: number;
  name: string;
  path: string;
  file: ServerInfo_DeckStorage_File;
}

export function listPublicDecks(folder: ServerInfo_DeckStorage_Folder | undefined, path = ''): PublicDeckEntry[] {
  if (!folder) {
    return [];
  }
  return folder.items.flatMap((item) => {
    if (item.file && item.id) {
      return [{ id: item.id, name: item.name || `Deck #${item.id}`, path, file: item.file }];
    }
    return item.folder ? listPublicDecks(item.folder, joinDeckPath(path, item.name)) : [];
  });
}

export function allDeckFolderPaths(root: ServerInfo_DeckStorage_Folder | undefined): string[] {
  const out = [''];
  const walk = (folder: ServerInfo_DeckStorage_Folder, path: string) => {
    for (const item of folder.items) {
      if (item.folder) {
        const childPath = joinDeckPath(path, item.name);
        out.push(childPath);
        walk(item.folder, childPath);
      }
    }
  };
  if (root) {
    walk(root, '');
  }
  return [out[0], ...out.slice(1).sort((a, b) => a.localeCompare(b))];
}

export interface DeckFolderNode {
  name: string;
  path: string;
  deckCount: number;
  visibility: DeckVisibility;
  children: DeckFolderNode[];
}

export function deckFolderTree(root: ServerInfo_DeckStorage_Folder | undefined): DeckFolderNode[] {
  const walk = (folder: ServerInfo_DeckStorage_Folder, path: string, inherited: boolean): DeckFolderNode[] =>
    folder.items
      .filter((item) => item.folder)
      .map((item) => {
        const childPath = joinDeckPath(path, item.name);
        return {
          name: item.name,
          path: childPath,
          deckCount: flattenFolder(item.folder!, childPath).length,
          visibility: deckVisibility(item.folder!.isPublic, inherited),
          children: walk(item.folder!, childPath, inherited || !!item.folder!.isPublic),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  return root ? walk(root, '', !!root.isPublic) : [];
}

export const FOLDER_NAME_PROBLEM_KEYS = {
  empty: 'CreateFolder.problem.empty',
  tooLong: 'CreateFolder.problem.tooLong',
  nameTooLong: 'CreateFolder.problem.nameTooLong',
  exists: 'CreateFolder.problem.exists',
} as const;

export type FolderNameProblem = keyof typeof FOLDER_NAME_PROBLEM_KEYS;

export function checkNewFolderName(
  name: string,
  parentPath: string,
  siblings: readonly string[],
): { name: string } | { problem: FolderNameProblem } {
  const cleaned = name.trim().replace(/\//g, '-');
  if (!cleaned) {
    return { problem: 'empty' };
  }
  if (deckPathTooLong(joinDeckPath(parentPath, cleaned))) {
    return { problem: 'tooLong' };
  }
  if (deckFolderNameTooLong(cleaned)) {
    return { problem: 'nameTooLong' };
  }
  if (siblings.some((sibling) => sameFolderName(sibling, cleaned))) {
    return { problem: 'exists' };
  }
  return { name: cleaned };
}
