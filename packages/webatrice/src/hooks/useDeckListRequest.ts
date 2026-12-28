import { useCallback, useSyncExternalStore } from 'react';
import { useStore } from 'react-redux';
import type { Store } from '@reduxjs/toolkit';

import { server, type CommandFailedPayload } from '@cockatrice/datatrice';
import { useWebClient } from '@cockatrice/datatrice/react';
import type { ServerInfo_DeckStorage_Folder } from '@cockatrice/sockatrice/generated';
import type { RootState } from '@app/store';

type Listing = { status: 'idle' | 'pending' | 'ready' } | { status: 'failed'; failure?: CommandFailedPayload['failure'] };

// DeckList has no request ID. Share one in-flight request per store across the page,
// the lobby, moves and imports. Only a list reply can validate the cached tree.
function createRequests(store: Store<RootState>) {
  let session = server.Selectors.selectSessionEpoch(store.getState());
  let listing: Listing = { status: 'idle' };
  const listeners = new Set<() => void>();
  let unsubscribe: (() => void) | undefined;

  const release = () => {
    if (!listeners.size && listing.status !== 'pending') {
      unsubscribe?.();
      unsubscribe = undefined;
    }
  };
  const publish = (next: Listing) => {
    listing = next;
    listeners.forEach((listener) => listener());
    release();
  };
  const observe = () => {
    const state = store.getState();
    const epoch = server.Selectors.selectSessionEpoch(state);
    if (epoch !== session || !server.Selectors.getIsConnected(state)) {
      session = epoch;
      if (listing.status !== 'idle') {
        publish({ status: 'idle' });
      }
    } else if (server.Actions.backendDecks.match(state.action)) {
      publish({ status: state.action.payload.deckList.root ? 'ready' : 'failed' });
    } else if (server.Actions.deckListFailed.match(state.action)) {
      publish({ status: 'failed', failure: state.action.payload.failure });
    }
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      unsubscribe ??= store.subscribe(observe);
      return () => {
        listeners.delete(listener);
        release();
      };
    },
    getSnapshot: () => listing,
    begin() {
      if (listing.status === 'pending' || !server.Selectors.getIsConnected(store.getState())) {
        return false;
      }
      session = server.Selectors.selectSessionEpoch(store.getState());
      unsubscribe ??= store.subscribe(observe);
      publish({ status: 'pending' });
      return true;
    },
  };
}

const byStore = new WeakMap<Store<RootState>, ReturnType<typeof createRequests>>();

export function useDeckListRequest() {
  const store = useStore<RootState>();
  const client = useWebClient();
  if (!byStore.has(store)) {
    byStore.set(store, createRequests(store));
  }
  const requests = byStore.get(store)!;
  const listing = useSyncExternalStore(requests.subscribe, requests.getSnapshot);
  const request = useCallback(() => {
    if (requests.begin()) {
      client.request.session.deckList();
    }
  }, [client, requests]);
  const isCurrent = () => listing.status === 'ready' && requests.getSnapshot() === listing;
  // Folder commands also depend on the exact tree the user saw, including local
  // updates made between list responses. Recheck it synchronously before sending.
  const isCurrentFolder = (root: ServerInfo_DeckStorage_Folder | undefined) =>
    !!root && isCurrent() && server.Selectors.getBackendDecks(store.getState())?.root === root;
  // A move starts a new list request and continues in synchronous response
  // handlers, where the rendered listing can still be the previous snapshot.
  const isReady = () => requests.getSnapshot().status === 'ready';
  return { listing, request, isCurrent, isCurrentFolder, isReady };
}
