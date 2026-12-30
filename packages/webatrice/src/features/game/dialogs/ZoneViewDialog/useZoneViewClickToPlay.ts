import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { useStore } from 'react-redux';
import { games, type ZoneEntry } from '@cockatrice/datatrice';
import { useWebClient } from '@cockatrice/datatrice/react';

import { usePreference } from '@app/hooks';
import { lookupCardsCached } from '@app/services';
import type { RootState } from '@app/store';
import { playCardMoves } from '../../components/context-menus/CardContextMenu/handCardMenu.actions';
import { usePlayerZoneCommands } from '../../components/ui/GameBoardCell/usePlayerZoneCommands';
import { useGameId } from '../../components/ui/GameIdContext';
import { seatCardMetaFromLookup } from '../../components/ui/PlayerBoard/useSeatCardMetadata';
import { isAltOnly } from '../../components/ui/PlayerBoard/useSeatClickToPlay';
import { SEAT_DRAG_THRESHOLD_PX, type SeatDragStart } from '../../components/ui/SeatDragContext';
import { computeCanAct } from '../../hooks/useGameAccess';
import { useStillWanted } from '../../hooks/useStillWanted';
import { isHiddenZone } from '../../utils/zones';

type Card = { id: string; name: string };

// Browsers expose the click count, but not the user's double-click interval.
// This delay only affects the visual collapse of a multi-selection.
const COLLAPSE_DELAY_MS = 500;

function stillInView(cards: readonly Card[], original: ZoneEntry, current: ZoneEntry): readonly Card[] {
  if (isHiddenZone(original)) {
    // A position can now address another copy of the same card. Require
    // the exact snapshot and check its numbering against the current count.
    const view = original.revealedCards;
    if (current !== original || !view || view.length > current.cardCount) {
      return [];
    }
    const first = original.revealedIsReversed ? original.cardCount - view.length : 0;
    return cards.filter(({ id, name }) => {
      const card = view[Number(id) - first];
      return card?.id === Number(id) && card.name === name;
    });
  }
  // Another card can leave while metadata loads. Only a removed or
  // replaced target loses its identity, even if its id is reused.
  return cards.filter(({ id }) => {
    const card = original.byId[Number(id)];
    return card && current.byId[Number(id)] === card;
  });
}

interface Options {
  playerId: number;
  zone: ZoneEntry | undefined;
  enabled: boolean;
  startDrag: SeatDragStart;
  selectedIds: ReadonlySet<string>;
  setSelectedIds: (ids: ReadonlySet<string>) => void;
}

export function useZoneViewClickToPlay({ playerId, zone, enabled, startDrag, selectedIds, setSelectedIds }: Options) {
  const gameId = useGameId();
  const store = useStore<RootState>();
  const { protobuf } = useWebClient();
  const commands = usePlayerZoneCommands(playerId);
  const doubleClick = usePreference('doubleClickToPlay');
  const playSelected = usePreference('clickPlaysAllSelected');
  const playToStack = usePreference('playToStack');
  const startWaiting = useStillWanted();
  const released = useRef<Card | null>(null);
  const first = useRef<{ card: Card; ids: ReadonlySet<string> } | null>(null);
  const collapse = useRef<number | undefined>(undefined);
  const hiddenLookup = useRef<{ zone: ZoneEntry; waiting: () => boolean } | null>(null);

  useEffect(() => () => window.clearTimeout(collapse.current), [selectedIds]);
  useEffect(() => {
    first.current = null;
  }, [enabled, zone, doubleClick]);

  const play = async (cards: readonly Card[], faceDown: boolean) => {
    if (!commands || gameId == null || !zone || !cards.length) {
      return;
    }
    const playable = () => {
      const game = games.Selectors.getGame(store.getState(), gameId);
      const current = game?.players[playerId]?.zones[zone.name];
      if (!game || !current || game.replay || !computeCanAct(game, playerId)
        || (isHiddenZone(zone) && protobuf.hasPendingZoneChange(gameId, playerId, zone.name, game.localPlayerId))
        || !games.seatedPlayersOf(game).includes(game.players[playerId])) {
        return [];
      }
      return stillInView(cards, zone, current);
    };
    const targets = playable();
    if (!targets.length) {
      return;
    }
    const stillWanted = startWaiting();
    // Until the lookup finishes there is no outgoing command to guard
    // against a second click on the same snapshot.
    if (isHiddenZone(zone)) {
      if (hiddenLookup.current?.zone === zone && hiddenLookup.current.waiting()) {
        return;
      }
      hiddenLookup.current = { zone, waiting: stillWanted };
    }
    const results = faceDown ? undefined : await lookupCardsCached([...new Set(targets.map((c) => c.name))]).catch(() => undefined);
    if (hiddenLookup.current?.waiting === stillWanted) {
      hiddenLookup.current = null;
    }
    if (!stillWanted()) {
      return;
    }
    const meta = (name: string) => {
      const result = results?.get(name);
      return result && seatCardMetaFromLookup(result, name);
    };
    for (const move of playCardMoves(playable(), meta, { faceDown, playToStack })) {
      commands.moveCards(zone.name, [move.card], move.to);
    }
  };

  const onCardPointerDown = (event: PointerEvent<HTMLElement>, card: Card) => {
    window.clearTimeout(collapse.current);
    released.current = null;
    // A drag ending back on the card can still generate a browser click.
    // Only the sensor knows whether the press ever crossed its threshold.
    startDrag(event, [card], (up) => {
      // A judge can click another seat's card here but cannot start a drag.
      const distance = Math.max(Math.abs(up.clientX - event.clientX), Math.abs(up.clientY - event.clientY));
      if (enabled && up.pointerId === event.pointerId && distance <= SEAT_DRAG_THRESHOLD_PX) {
        released.current = card;
      }
    });
  };

  const onCardClick = (event: MouseEvent<HTMLElement>, card: Card, shown: readonly Card[]) => {
    // A native double-click also sends two clicks. Count only the first in
    // single-click mode and require two clean releases on the same card otherwise.
    const valid = enabled && released.current === card && event.button === 0 && !isAltOnly(event);
    released.current = null;
    const previous = first.current;
    first.current = null;
    if (!valid) {
      return;
    }

    let ids = selectedIds;
    if (event.detail === 1) {
      if (event.ctrlKey || event.metaKey) {
        const next = new Set(ids);
        if (!next.delete(card.id)) {
          next.add(card.id);
        }
        ids = next;
        setSelectedIds(ids);
      } else if (!ids.has(card.id)) {
        ids = new Set([card.id]);
        setSelectedIds(ids);
      } else if (ids.size > 1) {
        const selectOne = () => setSelectedIds(new Set([card.id]));
        if (doubleClick) {
          collapse.current = window.setTimeout(selectOne, COLLAPSE_DELAY_MS);
        } else {
          selectOne();
        }
      }
      if (doubleClick) {
        first.current = { card, ids };
        return;
      }
    } else if (event.detail === 2 && doubleClick && previous?.card === card) {
      ids = previous.ids;
    } else {
      return;
    }

    // As on the board, a single click plays from the selection before
    // the toggle. A double-click uses the selection left by its first click.
    const playIds = doubleClick ? ids : selectedIds;
    const targets = playSelected && playIds.has(card.id) ? shown.filter((c) => playIds.has(c.id)) : [card];
    void play(targets.filter((c) => c.name && Number.isInteger(Number(c.id)) && Number(c.id) >= 0), event.shiftKey);
  };

  return { onCardPointerDown, onCardClick };
}
