import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { server, ServerCapability } from '@cockatrice/datatrice';
import type { SessionCommandFailedPayload } from '@cockatrice/datatrice';
import { useWebClient } from '@cockatrice/datatrice/react';
import type { DeckSetVisibilityParams, DeckShareCreateParams, Response_DeckShareCreate } from '@cockatrice/sockatrice/generated';
import { useCommandFailureMessage, useDeckListRequest, useReduxEffect, useRequestTracker } from '@app/hooks';
import { useAppSelector } from '@app/store';
import { useKnownHosts } from '@app/feature-widgets/known-hosts';

import { DECK_PATH_ERROR_KEYS, deckPathError, findDeckFolder, joinDeckPath, parentDeckPath } from '../deckFolders';
import { buildDeckShareLink, shareServerFromEndpoint } from '../deckSharing';
import { exceedsDeckStorageLimit } from '../deckStorageSize';
import type { DeckVisibility } from '../deckTree';

export function useDeckSharingSupported(): boolean {
  return useAppSelector((state) => server.Selectors.supports(state, ServerCapability.DECK_SHARING));
}

export function useShareServer(): { hostname: string; port: string; desktopPort?: string } | null {
  const webClient = useWebClient();
  const connected = useAppSelector(server.Selectors.getIsConnected);
  const knownHosts = useKnownHosts();
  const live = connected ? shareServerFromEndpoint(webClient.socket?.connectedEndpoint) : null;
  if (!live) {
    return null;
  }
  const protocol = new URL(live.hostname).protocol;
  const host = knownHosts.value?.hosts?.find(candidate => {
    const address = candidate.host.includes('/') ? candidate.host : `${candidate.host}:${candidate.port}`;
    return shareServerFromEndpoint(`${protocol}//${address}`)?.hostname === live.hostname;
  });
  return { ...live, desktopPort: host?.desktopPort };
}

export type DeckShareCreateState =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'created'; link: string; expiresAt: bigint; itemCount: number; copied: boolean }
  | { status: 'failed'; message: string };

export async function copyShareLink(link: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    return false;
  }
}

export interface FolderShare {
  path: string;
  id?: number;
  decks: ReadonlyMap<number, { name: string; colorIdentity: string }> | null;
}

function useFolderAccess() {
  const root = useAppSelector(server.Selectors.getBackendDecks)?.root;
  const { isCurrentFolder } = useDeckListRequest();
  const problem = (path: string) => deckPathError(root, path) ?? (isCurrentFolder(root) ? null : 'unavailable');
  return { root, problem };
}

export function useDeckShareCreate() {
  const webClient = useWebClient();
  const { t } = useTranslation();
  const describeFailure = useCommandFailureMessage();
  const shareServer = useShareServer();
  const { root, problem } = useFolderAccess();
  const [state, setState] = useState<DeckShareCreateState>({ status: 'idle' });
  const requests = useRequestTracker();
  const requestServer = useRef<NonNullable<typeof shareServer> | null>(null);

  useReduxEffect<{ share: Response_DeckShareCreate; requestId?: string }>(({ payload: { share, requestId } }) => {
    const linkServer = requestServer.current;
    if (!requests.isCurrent(requestId) || !linkServer) {
      return;
    }
    const link = buildDeckShareLink(window.location.href, { token: share.token, ...linkServer });
    setState({ status: 'created', link, expiresAt: share.expiresAt, itemCount: share.itemCount, copied: false });
    void copyShareLink(link).then((copied) => {
      if (!requests.isCurrent(requestId)) {
        return;
      }
      requests.cancel();
      setState((current) => (current.status === 'created' && current.link === link ? { ...current, copied } : current));
    });
  }, server.Types.DECK_SHARE_CREATED, [requests]);

  useReduxEffect<SessionCommandFailedPayload>(({ payload: { command, responseCode, failure, requestId } }) => {
    if (command !== 'deckShareCreate' || !requests.isCurrent(requestId)) {
      return;
    }
    requests.cancel();
    setState({
      status: 'failed',
      message: describeFailure(failure, t('DeckSharing.createFailed', { code: responseCode })),
    });
  }, server.Types.SESSION_COMMAND_FAILED, [requests, describeFailure, t]);

  // Servatrice shares direct files only. Keep the folder ID and the set of deck
  // IDs the user reviewed. A later addition must never enter the share by path.
  const reviewFolder = (path: string): FolderShare => {
    const parent = parentDeckPath(path);
    const item = findDeckFolder(root, parent)?.items.find((entry) => entry.folder && joinDeckPath(parent, entry.name) === path);
    if (!item?.folder || deckPathError(root, path)) {
      return { path, decks: null };
    }
    const decks = new Map<number, { name: string; colorIdentity: string }>();
    for (const child of item.folder.items) {
      if (child.folder && !child.file) {
        continue;
      }
      if (!child.file || child.folder || !Number.isSafeInteger(child.id) || child.id <= 0 || decks.has(child.id)) {
        return { path, decks: null };
      }
      decks.set(child.id, { name: child.name, colorIdentity: child.file.colorIdentity });
    }
    return { path, id: item.id, decks };
  };

  const folderItems = (reviewed: FolderShare) => {
    const { id, decks } = reviewFolder(reviewed.path);
    if (!decks || !reviewed.decks) {
      return { error: t('Decks.folderUnavailable') };
    }
    const changed = [...reviewed.decks].some(([deckId, deck]) => decks.get(deckId)?.name !== deck.name);
    if (id !== reviewed.id || decks.size !== reviewed.decks.size || changed) {
      return { error: t('Decks.shareFolderChanged') };
    }
    if (!decks.size) {
      return { error: t('Decks.shareFolderEmpty') };
    }
    return { error: null, items: Array.from(decks, ([deckId, { colorIdentity }]) => ({ deckId, colorIdentity })) };
  };

  const create = (input: Pick<DeckShareCreateParams, 'name' | 'items'> | { name: string; folder: FolderShare }) => {
    if (state.status === 'pending') {
      return;
    }
    if (!shareServer) {
      setState({ status: 'failed', message: t('DeckSharing.noServer') });
      return;
    }
    let params: DeckShareCreateParams;
    if ('folder' in input) {
      const issue = problem(input.folder.path);
      if (issue) {
        setState({ status: 'failed', message: t(DECK_PATH_ERROR_KEYS[issue]) });
        return;
      }
      const current = folderItems(input.folder);
      if (current.error !== null) {
        setState({ status: 'failed', message: current.error });
        return;
      }
      params = { name: input.name, items: current.items };
    } else {
      params = { name: input.name, items: input.items };
    }
    if (params.items?.some(({ deckList }) => deckList && exceedsDeckStorageLimit(deckList))) {
      setState({ status: 'failed', message: t('DeckStorageSize.share') });
      return;
    }
    requestServer.current = shareServer;
    setState({ status: 'pending' });
    webClient.request.session.deckShareCreate(params, requests.begin());
  };

  const reset = () => {
    requests.cancel();
    setState({ status: 'idle' });
  };

  return { state, create, reset, reviewFolder, folderItems };
}

export type VisibilityTarget = { deckId: number } | { folderPath: string };

export function useDeckVisibility() {
  const webClient = useWebClient();
  const { t } = useTranslation();
  const describeFailure = useCommandFailureMessage();
  const { problem: folderProblem } = useFolderAccess();
  const [error, setError] = useState<string | null>(null);

  useReduxEffect<SessionCommandFailedPayload>(({ payload: { command, responseCode, failure } }) => {
    if (command === 'deckSetVisibility') {
      setError(describeFailure(failure, t('DeckSharing.visibilityFailed', { code: responseCode })));
    }
  }, server.Types.SESSION_COMMAND_FAILED, [describeFailure, t]);

  const toggle = (target: VisibilityTarget, visibility: DeckVisibility) => {
    const problem = 'folderPath' in target && folderProblem(target.folderPath);
    if (problem) {
      setError(t(DECK_PATH_ERROR_KEYS[problem]));
      return;
    }
    const params: DeckSetVisibilityParams = { ...target, isPublic: visibility !== 'public' };
    webClient.request.session.deckSetVisibility(params);
  };

  return { toggle, error, clearError: () => setError(null) };
}
