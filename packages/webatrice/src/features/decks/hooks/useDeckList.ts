import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { server } from '@cockatrice/datatrice';
import type { CommandFailedPayload } from '@cockatrice/datatrice';
import { useWebClient } from '@cockatrice/datatrice/react';
import type { ServerInfo_DeckStorage_TreeItem } from '@cockatrice/sockatrice/generated';
import { newRequestId, useBackendDeckList, useCommandFailureMessage, useReduxEffect } from '@app/hooks';
import { emptyCod, parseCod } from '@app/services';
import { onSessionEnd, sessionGeneration } from '@app/services/session';
import type { RootState } from '@app/store';

import { deleteCachedDeck } from '../deckEditorCache';
import { trackDeckImport } from '../deckImportUnload';
import { dropCleanCachedDecks, getDeckSaveRegistry } from '../deckSaveRegistry';
import {
  allDeckFolderPaths,
  checkNewFolderName,
  deckFolderEntry,
  deckFolderTree,
  deckMoveTarget,
  deckPathError,
  DECK_PATH_ERROR_KEYS,
  decksUnderFolder,
  listDeckFolder,
  type DeckFolderEntry,
  type DeckFolderNode,
  type DeckFolderView,
  type DeckMoveTarget,
} from '../deckFolders';
import { exceedsDeckStorageLimit } from '../deckStorageSize';
import { summariesEqual, summarizeDeck, type DeckSummary } from '../deckSummary';
import type { FlatDeck } from '../deckTree';
import {
  deckSummaryScope, deckSummaryRevision, invalidateDeckSummary, onDeckSummaryInvalidated,
  readDeckSummaries, writeDeckSummary, type CachedDeckSummary,
} from '../deckSummaryCache';
import { useDeckMove } from './useDeckMove';

const FOLDER_NAME_ERROR_KEYS = {
  empty: 'CreateFolder.problem.empty',
  tooLong: 'CreateFolder.problem.tooLong',
  nameTooLong: 'CreateFolder.problem.nameTooLong',
  exists: 'CreateFolder.problem.exists',
} as const;

const summaryCache: Map<number, DeckSummary> = new Map();
const documentCache: Map<number, string> = new Map();
const summaryRequestedCache: Set<number> = new Set();
const summaryVersions = new Map<number, string>();
let memoryScope: string | null = null;

export function clearDecksListCache(): void {
  summaryCache.clear();
  documentCache.clear();
  summaryRequestedCache.clear();
  summaryVersions.clear();
}
onSessionEnd(clearDecksListCache);
onDeckSummaryInvalidated((scope, deckId) => {
  if (scope === memoryScope) {
    summaryCache.delete(deckId);
    documentCache.delete(deckId);
    summaryRequestedCache.delete(deckId);
    summaryVersions.delete(deckId);
  }
});

function forgetDeck(deckId: number): void {
  deleteCachedDeck(deckId);
  summaryCache.delete(deckId);
  documentCache.delete(deckId);
  summaryRequestedCache.delete(deckId);
}

const SERVER_UNNAMED_DECK = 'Unnamed deck';

function storedName(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const nameEl = Array.from(doc.documentElement.children).find((el) => el.tagName === 'deckname');
  return nameEl?.textContent || SERVER_UNNAMED_DECK;
}

interface PendingUpload {
  path: string;
  name: string;
  requestId: string;
  importSession?: number;
  onFailure?: (message: string) => void;
}

export interface FolderCheck {
  pending: boolean;
  error: string | null;
  retry: (() => void) | null;
}

export interface DeckUploadDestination extends FolderCheck {
  publicPath: string | null;
  confirmed: boolean;
  confirm: (checked: boolean) => void;
}

export interface UseDeckList {
  listing: ReturnType<typeof useBackendDeckList>['listing'];
  folderCheck: FolderCheck;
  uploadDestination: DeckUploadDestination;
  checkDestination: () => void;
  isConnected: boolean;
  loading: boolean;
  listError: string | null;
  storageError: string | null;
  dismissStorageError: () => void;
  folder: DeckFolderView;
  folderError: string | null;
  decks: FlatDeck[];
  folderTree: DeckFolderNode[];
  currentFolder: DeckFolderEntry | null;
  summaries: ReadonlyMap<number, DeckSummary>;
  documents: ReadonlyMap<number, string>;
  detailsSaved: (deckId: number, xml: string) => void;
  folderPaths: string[];
  moveTarget: (path: string) => DeckMoveTarget;
  decksUnder: (path: string) => FlatDeck[];
  deckTotal: number;
  publicDeckTotal: number;
  refresh: () => void;
  createDeck: (name: string, format: string) => boolean;
  importDeck: (xml: string, colorIdentity?: string, onFailure?: (message: string) => void) => boolean;
  dismissImport: () => void;
  deleteDeck: (deck: FlatDeck) => void;
  createFolder: (name: string) => boolean;
  deleteFolder: (path: string) => boolean;
  moveDeck: (deck: FlatDeck, targetPath: string, onDone?: () => void) => void;
}

export function useDeckList({ onDeckCreated, folderPath = '', openAfterCreate = true }: {
  onDeckCreated: (deckId: number) => void;
  folderPath?: string;
  openAfterCreate?: boolean;
}): UseDeckList {
  const webClient = useWebClient();
  const store = useStore<RootState>();
  const { t } = useTranslation();
  const describeFailure = useCommandFailureMessage();
  const scope = deckSummaryScope(store.getState(), webClient);
  if (memoryScope !== scope) {
    clearDecksListCache();
    memoryScope = scope;
  }
  const [storageError, setStorageError] = useState<string | null>(null);

  const [summaries, setSummaries] = useState<Map<number, DeckSummary>>(() => new Map(summaryCache));
  const [documents, setDocuments] = useState(() => new Map(documentCache));
  const requestedVersions = useRef(new Map<number, { creationTime: number; revision: number }>());
  const requestSummary = useCallback((deck: FlatDeck) => {
    if (requestedVersions.current.has(deck.id)) {
      return;
    }
    const revision = scope ? deckSummaryRevision(scope, deck.id) : 0;
    requestedVersions.current.set(deck.id, {
      creationTime: deck.creationTime, revision,
    });
    summaryVersions.set(deck.id, `${deck.creationTime}:${revision}`);
    summaryRequestedCache.add(deck.id);
    webClient.request.session.deckDownload(deck.id);
  }, [scope, webClient]);

  const clearSummaries = useCallback(() => {
    if (scope) {
      const listed = server.Selectors.getBackendDecks(store.getState());
      for (const deck of decksUnderFolder(listed?.root, '')) {
        void invalidateDeckSummary(scope, deck.id);
      }
    }
    summaryRequestedCache.clear();
    summaryVersions.clear();
    summaryCache.clear();
    documentCache.clear();
    setDocuments(new Map());
    dropCleanCachedDecks(getDeckSaveRegistry(store, webClient));
    setSummaries(new Map());
  }, [scope, store, webClient]);
  const { backendDecks, isConnected, listing, refresh, request, isCurrentFolder } = useBackendDeckList({ beforeRequest: clearSummaries });
  const listError = listing.status === 'failed' ? describeFailure(listing.failure, t('Decks.listError')) : null;

  const root = backendDecks?.root;
  const folder = useMemo(() => listDeckFolder(root, folderPath), [root, folderPath]);
  const folderPaths = useMemo(() => allDeckFolderPaths(root), [root]);
  const folderTree = useMemo(() => deckFolderTree(root), [root]);
  const currentFolder = useMemo(() => deckFolderEntry(root, folder.path), [root, folder.path]);
  const decks = useMemo(
    () => decksUnderFolder(root, folder.path).sort((a, b) => b.creationTime - a.creationTime),
    [root, folder.path],
  );
  const allDecks = useMemo(() => decksUnderFolder(root, ''), [root]);
  const deckTotal = allDecks.length;
  const publicDeckTotal = useMemo(() => allDecks.filter((deck) => deck.visibility !== 'private').length, [allDecks]);

  const pendingUploadsRef = useRef<PendingUpload[]>([]);
  const session = server.Selectors.selectSessionEpoch(store.getState());
  const takeUpload = (path: string, requestId?: string, treeItem?: ServerInfo_DeckStorage_TreeItem) => {
    const pending = pendingUploadsRef.current;
    // The server can shorten or replace a deck name. The import belongs to the request and path.
    const index = pending.findIndex((p) => p.requestId === requestId && p.path === path
      && (p.importSession !== undefined || !treeItem || p.name === treeItem.name));
    if (index < 0) {
      return;
    }
    const [upload] = pending.splice(index, 1);
    if (upload.importSession === undefined || upload.importSession === server.Selectors.selectSessionEpoch(store.getState())) {
      return upload;
    }
  };

  useReduxEffect<{ path: string; treeItem: ServerInfo_DeckStorage_TreeItem; requestId?: string }>(
    ({ payload: { path, treeItem, requestId } }) => {
      // Settle even a late New Deck reply, but leave an active import in control of navigation.
      const upload = takeUpload(path, requestId, treeItem);
      if (upload && treeItem.id && (upload.importSession !== undefined || openAfterCreate)) {
        onDeckCreated(treeItem.id);
      }
    },
    server.Types.DECK_UPLOAD,
    [onDeckCreated, openAfterCreate],
  );

  useReduxEffect<CommandFailedPayload & { path: string; requestId?: string }>(
    ({ payload: { path, failure, requestId } }) => {
      const failed = takeUpload(path, requestId);
      if (!failed) {
        return;
      }
      const report = failed.onFailure ?? setStorageError;
      report(describeFailure(failure, t('Decks.uploadFailed', { name: failed.name })));
    },
    server.Types.DECK_UPLOAD_FAILED,
    [describeFailure, t],
  );

  const folderError = useMemo(
    () => deckPathError(root, folderPath) ?? (folder.path !== folderPath ? 'unavailable' : null),
    [root, folderPath, folder.path],
  );
  const canWritePath = (error = folderError) => {
    if (error) {
      setStorageError(t(DECK_PATH_ERROR_KEYS[error]));
      return false;
    }
    return isCurrentFolder(root);
  };

  // A new top-level deck has no ancestor to inherit visibility from. Never substitute
  // that path for a missing folder. Only a current, unambiguous folder can accept a write.
  const publicDestination = useMemo(() => (
    folderPath && listing.status === 'ready' && deckMoveTarget(root, folderPath) === 'public'
      ? { path: folderPath, listing } : null
  ), [folderPath, listing, root]);
  const [consent, setConsent] = useState<typeof publicDestination>(null);
  const confirmed = publicDestination !== null && consent === publicDestination;
  const offline = isConnected ? null : t('ImportMenu.disconnected');
  const folderCheck: FolderCheck = {
    pending: listing.status === 'pending' || listing.status === 'idle',
    error: offline ?? listError ?? (folderError ? t(DECK_PATH_ERROR_KEYS[folderError]) : null),
    retry: isConnected && (listError || folderError) && listing.status !== 'pending' ? request : null,
  };
  const uploadDestination: DeckUploadDestination = {
    ...(folderPath ? folderCheck : { pending: false, error: offline, retry: null }),
    publicPath: publicDestination?.path ?? null,
    confirmed,
    confirm: (checked) => setConsent(checked ? publicDestination : null),
  };

  const canUpload = (xml: string) => {
    if (exceedsDeckStorageLimit(xml)) {
      setStorageError(t('DeckStorageSize.import'));
      return false;
    }
    if (!folderPath) {
      return server.Selectors.getIsConnected(store.getState());
    }
    if (!canWritePath()) {
      return false;
    }
    const target = deckMoveTarget(root, folderPath);
    return target === 'private' || (target === 'public' && confirmed);
  };

  const createDeck = (name: string, format: string): boolean => {
    const deckName = name || t('Decks.list.defaultDeckName');
    const xml = emptyCod(deckName, format);
    if (!canUpload(xml)) {
      return false;
    }
    const requestId = newRequestId();
    pendingUploadsRef.current.push({ path: folder.path, name: deckName, requestId });
    webClient.request.session.deckUpload(folder.path, 0, xml, undefined, undefined, requestId);
    return true;
  };

  const importDeck: UseDeckList['importDeck'] = (xml, colorIdentity = '', onFailure) => {
    if (session !== server.Selectors.selectSessionEpoch(store.getState()) || !canUpload(xml)) {
      return false;
    }
    const requestId = newRequestId();
    trackDeckImport(store, requestId);
    pendingUploadsRef.current.push({ path: folder.path, name: storedName(xml), requestId, importSession: session, onFailure });
    webClient.request.session.deckUpload(folder.path, 0, xml, undefined, colorIdentity, requestId);
    return true;
  };

  const deleteDeck = (deck: FlatDeck) => {
    webClient.request.session.deckDel(deck.id);
    forgetDeck(deck.id);
  };

  const createFolder = (name: string) => {
    if (!canWritePath()) {
      return false;
    }
    const checked = checkNewFolderName(name, folderPath, folder.folders.map((entry) => entry.name));
    if ('problem' in checked) {
      setStorageError(t(FOLDER_NAME_ERROR_KEYS[checked.problem]));
      return false;
    }
    webClient.request.session.deckNewDir(folder.path, checked.name);
    return true;
  };

  const deleteFolder = (path: string) => {
    if (!path || !canWritePath(deckPathError(root, path))) {
      return false;
    }
    for (const deck of decksUnderFolder(root, path)) {
      forgetDeck(deck.id);
    }
    webClient.request.session.deckDelDir(path);
    return true;
  };

  const moveDeck = useDeckMove((deck, copyId) => {
    const summary = summaryCache.get(deck.id);
    if (summary) {
      summaryCache.set(copyId, summary);
      summaryRequestedCache.add(copyId);
      setSummaries((prev) => new Map(prev).set(copyId, summary));
    }
    deleteDeck(deck);
  }, setStorageError);

  useEffect(() => {
    if (!isConnected || !root) {
      return;
    }
    let active = true;
    const generation = sessionGeneration();
    const revisions = new Map(decks.map((deck) => [deck.id, scope ? deckSummaryRevision(scope, deck.id) : 0]));
    const apply = (rows: CachedDeckSummary[]) => {
      if (!active || generation !== sessionGeneration() || scope !== deckSummaryScope(store.getState(), webClient)) {
        return;
      }
      const cached = new Map(rows.map((row) => [row.deckId, row]));
      for (const deck of decks) {
        const revision = scope ? deckSummaryRevision(scope, deck.id) : 0;
        const version = `${deck.creationTime}:${revision}`;
        if (summaryVersions.get(deck.id) === version && summaryRequestedCache.has(deck.id)) {
          continue;
        }
        const row = revisions.get(deck.id) === revision ? cached.get(deck.id) : undefined;
        summaryVersions.set(deck.id, version);
        summaryRequestedCache.add(deck.id);
        if (row) {
          summaryCache.set(deck.id, row.summary);
          documentCache.set(deck.id, row.document);
        } else {
          summaryCache.delete(deck.id);
          documentCache.delete(deck.id);
          requestSummary(deck);
        }
      }
      setSummaries(new Map(summaryCache));
      setDocuments(new Map(documentCache));
    };
    const persisted = scope ? readDeckSummaries(scope, allDecks) : undefined;
    if (persisted) {
      void persisted.then(apply);
    } else {
      apply([]);
    }
    return () => {
      active = false;
    };
  }, [isConnected, decks, allDecks, root, scope, store, webClient, requestSummary]);

  useReduxEffect<{ deckId: number; deck: string }>(
    ({ payload }) => {
      const requested = requestedVersions.current.get(payload.deckId);
      requestedVersions.current.delete(payload.deckId);
      const currentDeck = decksUnderFolder(server.Selectors.getBackendDecks(store.getState())?.root, '')
        .find((deck) => deck.id === payload.deckId);
      if (scope && requested && (requested.revision !== deckSummaryRevision(scope, payload.deckId)
        || requested.creationTime !== currentDeck?.creationTime)) {
        if (currentDeck) {
          requestSummary(currentDeck);
        }
        return;
      }
      try {
        const next = summarizeDeck(parseCod(payload.deck));
        if (scope && requested && deckSummaryRevision(scope, payload.deckId) === requested.revision) {
          void writeDeckSummary({
            scope, deckId: payload.deckId, creationTime: requested.creationTime, summary: next, document: payload.deck,
          }, requested.revision);
        }
        documentCache.set(payload.deckId, payload.deck);
        setDocuments((prev) => new Map(prev).set(payload.deckId, payload.deck));
        summaryCache.set(payload.deckId, next);
        setSummaries((prev) => {
          const existing = prev.get(payload.deckId);
          if (existing && summariesEqual(existing, next)) {
            return prev;
          }
          const out = new Map(prev);
          out.set(payload.deckId, next);
          return out;
        });
      } catch {
        // Malformed XML — leave the row without a summary.
      }
    },
    server.Types.DECK_DOWNLOADED,
    [],
  );

  useReduxEffect<CommandFailedPayload & { deckId: number }>(
    ({ payload: { deckId } }) => {
      const requested = requestedVersions.current.get(deckId);
      requestedVersions.current.delete(deckId);
      const currentDeck = decksUnderFolder(server.Selectors.getBackendDecks(store.getState())?.root, '')
        .find((deck) => deck.id === deckId);
      if (scope && requested && currentDeck && (requested.revision !== deckSummaryRevision(scope, deckId)
        || requested.creationTime !== currentDeck.creationTime)) {
        requestSummary(currentDeck);
      }
    },
    server.Types.DECK_DOWNLOAD_FAILED,
  );

  return {
    isConnected,
    loading: !backendDecks,
    listError,
    storageError,
    dismissStorageError: () => setStorageError(null),
    folder,
    folderError: folderError ? t(DECK_PATH_ERROR_KEYS[folderError]) : null,
    decks,
    folderTree,
    currentFolder,
    summaries,
    documents,
    detailsSaved: (deckId, xml) => {
      if (scope !== deckSummaryScope(store.getState(), webClient)) {
        return;
      }
      if (scope) {
        void invalidateDeckSummary(scope, deckId);
      }
      const summary = summarizeDeck(parseCod(xml));
      const listed = allDecks.find((deck) => deck.id === deckId);
      if (listed) {
        summaryVersions.set(deckId, `${listed.creationTime}:${scope ? deckSummaryRevision(scope, deckId) : 0}`);
        summaryRequestedCache.add(deckId);
      }
      documentCache.set(deckId, xml);
      summaryCache.set(deckId, summary);
      setDocuments((prev) => new Map(prev).set(deckId, xml));
      setSummaries((prev) => new Map(prev).set(deckId, summary));
    },
    folderPaths,
    moveTarget: (path) => deckMoveTarget(root, path),
    decksUnder: (path: string) => decksUnderFolder(root, path),
    deckTotal,
    publicDeckTotal,
    refresh,
    listing,
    folderCheck,
    checkDestination: request,
    uploadDestination,
    createDeck,
    importDeck,
    dismissImport: () => {
      // An already sent command still owns its unload guard until it settles.
      pendingUploadsRef.current = pendingUploadsRef.current.filter((upload) => upload.importSession === undefined);
      setConsent(null);
    },
    deleteDeck,
    createFolder,
    deleteFolder,
    moveDeck,
  };
}
