import { useLayoutEffect, useSyncExternalStore } from 'react';

import { games } from '@cockatrice/datatrice';
import { useAppSelector, type RootState } from '@app/store';

import { parseCardKey, type CardKey } from '../../utils/CardRegistry/CardRegistryContext';
import type { CardPreviewStore } from './CardPreviewContext';
import { useGameId } from './GameIdContext';

/** The card while its seat still shows it. A conceded player's cards stay in the store, but their seat is gone. */
function selectBoardCard(state: RootState, gameId: number | undefined, source: CardKey) {
  const at = parseCardKey(source);
  const player = gameId != null && at ? games.Selectors.getPlayer(state, gameId, at.playerId) : undefined;
  return at && player && !player.properties.conceded ? player.zones[at.zone]?.byId[at.cardId] : undefined;
}

function PreviewedCard({ store, source }: { store: CardPreviewStore; source: CardKey }) {
  const gameId = useGameId();
  const card = useAppSelector((state) => selectBoardCard(state, gameId, source));
  // Before the browser paints, so a hidden card is never shown beside its back.
  useLayoutEffect(() => {
    store.updateBoardCard(source, card && (card.faceDown ? null : {
      name: card.name,
      scryfallId: card.providerId,
      pt: card.pt || undefined,
      annotation: card.annotation || undefined,
    }));
  }, [store, source, card]);
  return null;
}

/**
 * Keeps previews of hand, battlefield and stack cards in step with the game: hidden while the card is face down, updated
 * when it becomes another card and dropped once it leaves its zone. Only the cards being previewed are watched, so the
 * board doesn't draw again for it.
 */
export function BoardPreviewSync({ store }: { store: CardPreviewStore }) {
  const sources = useSyncExternalStore(store.subscribe, store.getBoardSources);
  return sources.map((source) => <PreviewedCard key={source} store={store} source={source} />);
}
