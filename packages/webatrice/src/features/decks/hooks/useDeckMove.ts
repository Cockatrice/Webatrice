import { useCallback, useEffect, useRef } from 'react';
import { useStore } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { server, type CommandFailedPayload } from '@cockatrice/datatrice';
import { useWebClient } from '@cockatrice/datatrice/react';
import { useActionFeed, useCommandFailureMessage, useDeckListRequest, useReduxEffect, useRequestTracker } from '@app/hooks';
import { onSessionEnd } from '@app/services/session';
import { useAppSelector, type RootState } from '@app/store';

import { deckMoveTarget, decksUnderFolder, type DeckMoveTarget } from '../deckFolders';
import { getDeckSaveRegistry, holdsUnsavedWork, type DeckSaveSnapshot } from '../deckSaveRegistry';
import { exceedsDeckStorageLimit } from '../deckStorageSize';
import type { FlatDeck } from '../deckTree';

interface Move {
  deck: FlatDeck;
  target: string;
  reviewedTarget: DeckMoveTarget;
  save: DeckSaveSnapshot;
  stage: 'listing' | 'downloading' | 'uploading';
  onDone?: () => void;
}

export function useDeckMove(onCopied: (deck: FlatDeck, copyId: number) => void, onError: (message: string) => void) {
  const client = useWebClient();
  const store = useStore<RootState>();
  const registry = getDeckSaveRegistry(store, client);
  const { t } = useTranslation();
  const describeFailure = useCommandFailureMessage();
  const requests = useRequestTracker();
  const { request: listDecks, isReady } = useDeckListRequest();
  const reviewedRoot = useAppSelector(server.Selectors.getBackendDecks)?.root;
  const pending = useRef<Move | null>(null);
  const finish = useCallback(() => {
    const move = pending.current;
    pending.current = null;
    requests.cancel();
    move?.onDone?.();
  }, [requests]);
  useEffect(() => onSessionEnd(finish), [finish]);
  useReduxEffect(finish, [server.Types.DISCONNECTED, server.Types.CLEAR_STORE]);

  const check = ({ deck, target, reviewedTarget, save, stage }: Move, state = store.getState()): FlatDeck | undefined => {
    const root = server.Selectors.getBackendDecks(state)?.root;
    const source = decksUnderFolder(root, '').find((item) => item.id === deck.id);
    const unsaved = holdsUnsavedWork(registry, deck.id);
    const destination = deckMoveTarget(root, target);
    const wouldPublish = deck.visibility === 'private' && destination === 'public';
    const changed = destination !== reviewedTarget;
    if (server.Selectors.getIsConnected(state) && (stage === 'listing' || isReady())
      && source && source.path === deck.path && source.name === deck.name
      && source.creationTime === deck.creationTime && source.visibility === deck.visibility
      && destination !== 'missing' && destination !== 'ambiguous' && !wouldPublish && !changed
      && !unsaved && registry.getSnapshot(deck.id) === save) {
      return source;
    }
    const key = stage === 'uploading' ? 'MoveDeck.keptOriginal'
      : unsaved ? 'MoveDeck.unsaved' : wouldPublish ? 'MoveDeck.privateOnly'
        : destination === 'ambiguous' ? 'MoveDeck.ambiguous'
          : changed && destination !== 'missing' ? 'MoveDeck.visibilityChanged' : 'Decks.moveFailed';
    onError(t(key, { name: deck.name }));
    finish();
    return undefined;
  };

  useReduxEffect(() => {
    const move = pending.current;
    if (move?.stage === 'listing' && check(move)) {
      move.stage = 'downloading';
      client.request.session.deckDownload(move.deck.id, requests.begin());
    }
  }, server.Types.BACKEND_DECKS);

  useReduxEffect<{ deckId: number; deck: string; requestId?: string }>(({ payload: { deckId, deck, requestId } }) => {
    const move = pending.current;
    if (move?.stage !== 'downloading' || move.deck.id !== deckId || !requests.isCurrent(requestId)) {
      return;
    }
    const source = check(move);
    if (source) {
      if (exceedsDeckStorageLimit(deck)) {
        onError(t('DeckStorageSize.move'));
        finish();
        return;
      }
      move.stage = 'uploading';
      client.request.session.deckUpload(move.target, 0, deck, source.isPublic, source.colorIdentity, requestId);
    }
  }, server.Types.DECK_DOWNLOADED);

  useActionFeed((action, before) => {
    const move = pending.current;
    if (move?.stage !== 'uploading' || !server.Actions.deckUpload.match(action)) {
      return;
    }
    const { path, treeItem, requestId } = action.payload;
    if (path !== move.target || !requests.isCurrent(requestId)) {
      return;
    }
    if (!treeItem.id || treeItem.id === move.deck.id) {
      onError(t('Decks.moveFailed', { name: move.deck.name }));
    } else if (check(move, before)) {
      onCopied(move.deck, treeItem.id);
    }
    finish();
  }, (action) => action.type === server.Types.DECK_UPLOAD);

  useReduxEffect<CommandFailedPayload & { requestId?: string }>(({ type, payload: { requestId, failure } }) => {
    const move = pending.current;
    const stage = type === server.Types.DECK_LIST_FAILED ? 'listing'
      : type === server.Types.DECK_DOWNLOAD_FAILED ? 'downloading' : 'uploading';
    if (move?.stage === stage && (stage === 'listing' || requests.isCurrent(requestId))) {
      onError(describeFailure(failure, t('Decks.moveFailed', { name: move.deck.name })));
      finish();
    }
  }, [server.Types.DECK_LIST_FAILED, server.Types.DECK_DOWNLOAD_FAILED, server.Types.DECK_UPLOAD_FAILED]);

  return (deck: FlatDeck, target: string, onDone?: () => void) => {
    if (pending.current || target === deck.path) {
      onDone?.();
      return;
    }
    const reviewedTarget = deckMoveTarget(reviewedRoot, target);
    pending.current = { deck, target, reviewedTarget, save: registry.getSnapshot(deck.id), stage: 'listing', onDone };
    if (check(pending.current)) {
      listDecks();
    }
  };
}
