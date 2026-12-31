import { useCallback, useEffect, useMemo } from 'react';
import { server } from '@cockatrice/datatrice';
import type { ServerInfo_DeckStorage_Folder } from '@cockatrice/sockatrice/generated';
import type { ListedDeckBanner } from '@app/services';
import { useAppSelector } from '@app/store';
import { useDeckListRequest } from './useDeckListRequest';

export interface BackendDeck extends ListedDeckBanner {
  id: number;
  name: string;
}

export function flattenBackendDecks(folder: ServerInfo_DeckStorage_Folder | undefined): BackendDeck[] {
  return (folder?.items ?? []).flatMap(item => item.file
    ? [{
      id: item.id,
      name: item.name,
      bannerCardName: item.file.bannerCardName || undefined,
      bannerCardProvider: item.file.bannerCardProvider || undefined,
    }]
    : item.folder ? flattenBackendDecks(item.folder) : []);
}

export function useBackendDeckList({ beforeRequest }: { beforeRequest?: () => void } = {}) {
  const { listing, request, isCurrentFolder } = useDeckListRequest();
  const backendDecks = useAppSelector(server.Selectors.getBackendDecks);
  const isConnected = useAppSelector(server.Selectors.getIsConnected);
  const refresh = useCallback(() => {
    if (!isConnected) {
      return;
    }
    beforeRequest?.();
    request();
  }, [request, isConnected, beforeRequest]);
  useEffect(() => {
    if (!backendDecks) {
      refresh();
    }
  }, [backendDecks, refresh]);
  const decks = useMemo(() => flattenBackendDecks(backendDecks?.root), [backendDecks]);
  return { backendDecks, isConnected, decks, loading: !backendDecks, listing, request, isCurrentFolder, refresh };
}
