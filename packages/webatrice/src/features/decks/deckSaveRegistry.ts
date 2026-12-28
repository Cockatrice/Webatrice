import { server, type CommandFailedPayload } from '@cockatrice/datatrice';
import type { WebClient } from '@cockatrice/sockatrice';
import type { RootState } from '@app/store';
import { setUnloadRisk } from '../../services/unloadGuard';

import {
  clearDeckEditorCache,
  deleteCachedDeck,
  getCachedDeck,
  retainCachedDecks,
  setCachedDeck,
} from './deckEditorCache';
import { deckColorIdentity, deckSaveSignature, serializeDeckForSave } from './deckPersistence';
import { exceedsDeckStorageLimit } from './deckStorageSize';
import type { HydratedDeck } from './types';

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'failed' | 'tooLarge';
export type SaveOwner = 'editor' | 'storage';

export interface DeckSaveSnapshot {
  savedSignature: string | null;
  lastFailure: CommandFailedPayload | null;
  failedBy: SaveOwner | null;
  sizeBlockedBy: SaveOwner | null;
  pending: ReadonlyMap<number, string>;
  saveState: SaveState;
  isModified: boolean;
}

interface Entry {
  snapshot: DeckSaveSnapshot;
  dirty: boolean;
  lastSavedRequest: number;
  lastSettledRequest: number;
  waiters: Set<(saved: boolean) => void>;
}

type SessionStore = { getState: () => RootState; subscribe: (listener: () => void) => () => void };
const EMPTY: DeckSaveSnapshot = {
  savedSignature: null, lastFailure: null, failedBy: null, sizeBlockedBy: null,
  pending: new Map(), saveState: 'idle', isModified: false,
};

// A local refusal settles immediately. Older writes can still update the
// server baseline, but cannot clear the refusal or report this edit saved.
function saveResult({ snapshot, dirty }: Entry): boolean | null {
  if (snapshot.saveState === 'tooLarge') {
    return false;
  }
  if (snapshot.pending.size > 0 || (dirty && !snapshot.lastFailure)) {
    return null;
  }
  return !dirty && !snapshot.lastFailure;
}

export function createDeckSaveRegistry(store: SessionStore, client: WebClient) {
  const identity = () => {
    const state = store.getState();
    const serverName = server.Selectors.getName(state);
    const userName = server.Selectors.getUser(state)?.name;
    return server.Selectors.getIsConnected(state) && serverName && userName
      ? JSON.stringify([serverName, userName])
      : null;
  };
  let session = identity();
  const entries = new Map<number, Entry>();
  const listeners = new Set<() => void>();
  const unloadRisk = {};
  let nextRequest = 0;
  let unsubscribe: (() => void) | undefined;

  const emit = () => listeners.forEach((listener) => listener());
  const syncUnloadRisk = () => setUnloadRisk(unloadRisk, [...entries.values()].some(
    ({ snapshot }) => snapshot.isModified || snapshot.pending.size > 0,
  ));
  const answerWaiters = (entry: Entry, saved: boolean) => {
    const waiters = [...entry.waiters];
    entry.waiters.clear();
    waiters.forEach((resolve) => resolve(saved));
  };
  const syncSession = () => {
    const next = identity();
    if (session !== next) {
      session = next;
      entries.forEach((entry) => answerWaiters(entry, false));
      entries.clear();
      clearDeckEditorCache();
      syncUnloadRisk();
      emit();
    }
  };
  const initialize = (deckId: number, savedSignature: string | null) => {
    if (session == null || entries.has(deckId)) {
      return;
    }
    entries.set(deckId, {
      snapshot: { ...EMPTY, savedSignature }, dirty: false, lastSavedRequest: 0, lastSettledRequest: 0, waiters: new Set(),
    });
    emit();
  };
  const publish = (entry: Entry, patch: Partial<DeckSaveSnapshot> = {}) => {
    const snapshot = { ...entry.snapshot, ...patch };
    snapshot.saveState = entry.dirty ? 'dirty'
      : snapshot.sizeBlockedBy ? 'tooLarge'
        : snapshot.pending.size ? 'saving'
          : snapshot.lastFailure ? 'failed'
            : entry.lastSavedRequest ? 'saved' : 'idle';
    snapshot.isModified = snapshot.saveState === 'dirty' || snapshot.saveState === 'failed' || snapshot.saveState === 'tooLarge';
    entry.snapshot = snapshot;
    syncUnloadRisk();
    const result = saveResult(entry);
    if (result !== null) {
      answerWaiters(entry, result);
    }
    emit();
  };

  const registry = {
    connect() {
      syncSession();
      unsubscribe ??= store.subscribe(syncSession);
    },
    dispose() {
      unsubscribe?.();
      unsubscribe = undefined;
      entries.forEach((entry) => answerWaiters(entry, false));
      entries.clear();
      syncUnloadRisk();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot(deckId: number | null): DeckSaveSnapshot {
      return deckId == null ? EMPTY : entries.get(deckId)?.snapshot ?? EMPTY;
    },
    initialize,
    markSaved(deckId: number, savedSignature: string | null) {
      initialize(deckId, savedSignature);
      const entry = entries.get(deckId);
      if (!entry) {
        return;
      }
      answerWaiters(entry, false);
      entry.dirty = false;
      entry.lastSavedRequest = 0;
      entry.lastSettledRequest = nextRequest;
      publish(entry, { savedSignature, lastFailure: null, failedBy: null, sizeBlockedBy: null, pending: new Map() });
    },
    rebase(deckId: number, savedSignature: string) {
      initialize(deckId, savedSignature);
      const entry = entries.get(deckId);
      if (!entry || entry.dirty || entry.snapshot.pending.size > 0 || entry.snapshot.savedSignature === savedSignature) {
        return;
      }
      publish(entry, { savedSignature });
    },
    markDirty(deckId: number) {
      const entry = entries.get(deckId);
      if (!entry) {
        return;
      }
      entry.dirty = true;
      publish(entry);
    },
    discardChanges(deckId: number) {
      deleteCachedDeck(deckId);
      const entry = entries.get(deckId);
      if (entry) {
        answerWaiters(entry, false);
        entry.dirty = false;
        publish(entry, { lastFailure: null, failedBy: null, sizeBlockedBy: null });
      }
    },
    saveNow(deckId: number, deck: HydratedDeck, document?: { xml: string; colorIdentity?: string }, owner: SaveOwner = 'editor'):
      Promise<boolean> {
      registry.save(deckId, deck, document, owner);
      return registry.waitForSave(deckId);
    },
    waitForSave(deckId: number): Promise<boolean> {
      const entry = entries.get(deckId);
      if (!entry) {
        return Promise.resolve(false);
      }
      const result = saveResult(entry);
      if (result !== null) {
        return Promise.resolve(result);
      }
      return new Promise((resolve) => entry.waiters.add(resolve));
    },
    save(deckId: number, deck: HydratedDeck, document?: { xml: string; colorIdentity?: string }, owner: SaveOwner = 'editor') {
      syncSession();
      const entry = entries.get(deckId);
      if (!entry) {
        return;
      }
      const signature = deckSaveSignature(deck);
      const { pending, savedSignature, lastFailure } = entry.snapshot;
      const latestPending = [...pending.entries()].at(-1);
      const latestKnown = latestPending && latestPending[0] > entry.lastSavedRequest ? latestPending[1] : savedSignature;
      entry.dirty = false;
      if (signature === latestKnown && (pending.size > 0 || !lastFailure)) {
        // A storage patch can change XML escaping without changing the editor signature.
        publish(entry, { sizeBlockedBy: document && exceedsDeckStorageLimit(document.xml) ? owner : null });
        return;
      }
      const xml = document?.xml ?? serializeDeckForSave(deck);
      if (exceedsDeckStorageLimit(xml)) {
        publish(entry, { sizeBlockedBy: owner });
        return;
      }
      const requestId = ++nextRequest;
      publish(entry, { sizeBlockedBy: null, pending: new Map(pending).set(requestId, signature) });
      client.request.session.deckUpdate(
        deckId, xml, undefined, document?.colorIdentity ?? deckColorIdentity(deck.cards),
        (error) => {
          if (entries.get(deckId) !== entry || !entry.snapshot.pending.has(requestId)) {
            return;
          }
          const remaining = new Map(entry.snapshot.pending);
          remaining.delete(requestId);
          const patch: Partial<DeckSaveSnapshot> = { pending: remaining };
          if (requestId > entry.lastSettledRequest) {
            entry.lastSettledRequest = requestId;
            patch.lastFailure = error;
            patch.failedBy = error ? owner : null;
          }
          if (!error && requestId > entry.lastSavedRequest) {
            entry.lastSavedRequest = requestId;
            patch.savedSignature = signature;
            const cached = getCachedDeck(deckId);
            if (cached) {
              setCachedDeck(deckId, { ...cached, savedSignature: signature });
            }
          }
          publish(entry, patch);
        },
      );
    },
  };
  return registry;
}

type SnapshotSource = Pick<ReturnType<typeof createDeckSaveRegistry>, 'getSnapshot'>;

export function holdsUnsavedWork(registry: SnapshotSource, deckId: number, entry = getCachedDeck(deckId)): boolean {
  const snapshot = registry.getSnapshot(deckId);
  return snapshot.isModified || snapshot.pending.size > 0 || (!!entry && deckSaveSignature(entry.deck) !== entry.savedSignature);
}

export function dropCleanCachedDecks(registry: SnapshotSource): void {
  retainCachedDecks((deckId, entry) => holdsUnsavedWork(registry, deckId, entry));
}

export function dropCleanCachedDeck(registry: SnapshotSource, deckId: number): void {
  retainCachedDecks((id, entry) => id !== deckId || holdsUnsavedWork(registry, id, entry));
}

const registries = new WeakMap<SessionStore, WeakMap<WebClient, ReturnType<typeof createDeckSaveRegistry>>>();

export function getDeckSaveRegistry(store: SessionStore, client: WebClient) {
  let clients = registries.get(store);
  if (!clients) {
    clients = new WeakMap();
    registries.set(store, clients);
  }
  let registry = clients.get(client);
  if (!registry) {
    registry = createDeckSaveRegistry(store, client);
    clients.set(client, registry);
  }
  return registry;
}
