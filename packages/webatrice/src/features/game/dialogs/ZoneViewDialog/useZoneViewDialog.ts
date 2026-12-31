import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ZoneName } from '@cockatrice/sockatrice';
import { games, type ZoneEntry } from '@cockatrice/datatrice';

import { useAppSelector } from '@app/store';

import {
  revealedCardsToSeatCards,
  seatDisplayName,
  zoneToSeatCards,
} from '../../components/ui/GameBoardCell/usePlayerSeatViewModel';
import type { PlayerCardViewModel } from '../../components/ui/PlayerBoard/playerBoard.types';
import type { ZoneViewTarget } from '../../hooks/dialogs/gameDialogs.types';
import { zoneLabel } from '../shared/zoneLabels';
import { isOrderedView } from './zoneViewTarget';
import { isHiddenZone } from '../../utils/zones';

export interface ZoneViewData {
  zone: ZoneEntry | undefined;
  cards: PlayerCardViewModel[];
  count: number;
  title: string;
  isLocal: boolean;
}

export function zoneViewTitle(t: TFunction, view: ZoneViewTarget, playerName: string, shownCount: number): string {
  if (view.zoneName === ZoneName.DECK) {
    return isOrderedView(view)
      ? t(view.isReversed ? 'ZoneViewTitle.bottom' : 'ZoneViewTitle.top', { count: shownCount, player: playerName })
      : t('ZoneViewTitle.library', { player: playerName });
  }
  return t('ZoneViewTitle.zone', { zone: zoneLabel(t, view.zoneName), player: playerName });
}

export function useZoneViewDialog(gameId: number | undefined, view: ZoneViewTarget): ZoneViewData {
  const { t } = useTranslation();
  const { playerId, zoneName } = view;
  const zone = useAppSelector((state) =>
    gameId != null ? games.Selectors.getZone(state, gameId, playerId, zoneName) : undefined,
  );
  const realName = useAppSelector((state) =>
    gameId != null ? games.Selectors.getPlayer(state, gameId, playerId)?.properties.userInfo?.name : undefined,
  );
  const localPlayerId = useAppSelector((state) =>
    gameId != null ? games.Selectors.getLocalPlayerId(state, gameId) : undefined,
  );
  const isLocal = playerId === localPlayerId;

  const cards = useMemo(
    () => (isHiddenZone(zone) ? revealedCardsToSeatCards(zone?.revealedCards) : zoneToSeatCards(zone)),
    [zone],
  );
  const count = zone?.cardCount ?? cards.length;
  // The window takes focus before the server has sent its cards, and would be read out as "Top 0 cards".
  // Once they have come, the store drops them again when the last one leaves, and then 0 is right.
  const loadedView = useRef<ZoneViewTarget>(undefined);
  if (zone?.revealedCards) {
    loadedView.current = view;
  }
  const waiting = isOrderedView(view) && isHiddenZone(zone) && loadedView.current !== view;
  const shownCount = waiting ? Math.min(view.numberCards ?? 0, count) : cards.length;
  const title = zoneViewTitle(t, view, seatDisplayName(t, realName, isLocal, playerId), shownCount);

  return { zone, cards, count, title, isLocal };
}
