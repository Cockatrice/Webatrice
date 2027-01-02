import { useLayoutEffect, useSyncExternalStore } from 'react';

import { games } from '@cockatrice/datatrice';
import { ZoneName } from '@cockatrice/sockatrice';
import type { ServerInfo_Card } from '@cockatrice/sockatrice/generated';
import { useAppSelector, type RootState } from '@app/store';

import { parseCardKey, type CardKey } from '../../utils/CardRegistry/CardRegistryContext';
import type { BoardCardFace, CardPreviewStore } from './CardPreviewContext';
import { useGameId } from './GameIdContext';

/** The card while the board draws it: its owner has a seat and, if it is attached to another player's card, so do they. */
export function selectBoardCard(state: RootState, gameId: number | undefined, source: CardKey): ServerInfo_Card | undefined {
  const at = parseCardKey(source);
  const game = gameId != null ? games.Selectors.getGame(state, gameId) : undefined;
  if (!at || !game) {
    return undefined;
  }
  const seated = games.seatedPlayersOf(game);
  const zone = seated.find((player) => player.properties.playerId === at.playerId)?.zones[at.zone];
  const card = zone?.order.includes(at.cardId) ? zone.byId[at.cardId] : undefined;
  const attached = card && at.zone === ZoneName.TABLE && card.attachCardId >= 0 && card.attachZone === ZoneName.TABLE;
  return attached && !seated.some((player) => player.properties.playerId === card.attachPlayerId) ? undefined : card;
}

/** A card without a name is one this player isn't shown, even if its printing came along. */
export function boardCardFace(card: ServerInfo_Card | undefined): BoardCardFace {
  return card && (card.faceDown || !card.name ? null : {
    name: card.name,
    scryfallId: card.providerId,
    pt: card.pt || undefined,
    annotation: card.annotation || undefined,
  });
}

function PreviewedCard({ store, source }: { store: CardPreviewStore; source: CardKey }) {
  const gameId = useGameId();
  const card = useAppSelector((state) => selectBoardCard(state, gameId, source));
  // Before the browser paints, so a hidden card is never shown beside its back.
  useLayoutEffect(() => store.refreshBoardCards(), [store, card]);
  return null;
}

/**
 * Keeps previews of hand, battlefield and stack cards in step with the game: hidden while the card is face down, updated
 * when it changes and dropped once it leaves. Only the cards being previewed are watched, so the board doesn't draw again
 * for it.
 */
export function BoardPreviewSync({ store }: { store: CardPreviewStore }) {
  const sources = useSyncExternalStore(store.subscribe, store.getBoardSources);
  return sources.map((source) => <PreviewedCard key={source} store={store} source={source} />);
}
