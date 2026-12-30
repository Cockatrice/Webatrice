import { type Dispatch, type SetStateAction } from 'react';
import { ZoneName } from '@cockatrice/sockatrice';
import { usePreference } from '@app/hooks';

import { seatCardKey } from '../../../utils/selection';
import type { SeatSelection } from '../../../hooks/useSeatSelection';
import { useStillWanted } from '../../../hooks/useStillWanted';
import { playCardMove } from '../../context-menus/CardContextMenu/handCardMenu.actions';
import type {
  BattlefieldCardViewModel,
  PlayerCardCommands,
  PlayerCardViewModel,
  PlayerZoneCommands,
} from './playerBoard.types';
import { loadCardMeta, type SeatCardMeta } from './useSeatCardMetadata';

export type ClickToPlayZone = 'hand' | 'stack' | 'battlefield';

export interface ClickModifiers {
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

const NO_MODIFIERS: ClickModifiers = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };

export function isAltOnly({ shiftKey, altKey, ctrlKey, metaKey }: ClickModifiers): boolean {
  return altKey && !shiftKey && !ctrlKey && !metaKey;
}

interface UseSeatClickToPlayArgs {
  canAct: boolean;
  selection: SeatSelection | null;
  handDisplayList: readonly PlayerCardViewModel[];
  stackDisplayList: readonly PlayerCardViewModel[];
  battlefieldDisplayList: readonly BattlefieldCardViewModel[];
  cardMetaByName: ReadonlyMap<string, SeatCardMeta>;
  setCardMetaByName: Dispatch<SetStateAction<Map<string, SeatCardMeta>>>;
  zoneCommands: PlayerZoneCommands;
  cardCommands: PlayerCardCommands;
}

export function useSeatClickToPlay({
  canAct,
  selection,
  handDisplayList,
  stackDisplayList,
  battlefieldDisplayList,
  cardMetaByName,
  setCardMetaByName,
  zoneCommands,
  cardCommands,
}: UseSeatClickToPlayArgs) {
  const doubleClickToPlay = usePreference('doubleClickToPlay');
  const clickPlaysAllSelected = usePreference('clickPlaysAllSelected');
  const playToStack = usePreference('playToStack');
  const startWaiting = useStillWanted();

  const playCard = async (zone: 'hand' | 'stack', card: PlayerCardViewModel, faceDown: boolean, stillWanted: () => boolean) => {
    const cardId = Number(card.id);
    if (!Number.isFinite(cardId)) {
      return;
    }
    const from = zone === 'hand' ? ZoneName.HAND : ZoneName.STACK;
    const meta = faceDown ? undefined : await loadCardMeta(card.name, cardMetaByName, setCardMetaByName);
    if (!stillWanted()) {
      return;
    }
    const play = playCardMove(cardId, meta, { faceDown, playToStack: zone === 'hand' && playToStack, fromStack: zone === 'stack' });
    zoneCommands.moveCards(from, [play.card], play.to);
  };

  const targetsOf = <T extends PlayerCardViewModel>(
    zone: ClickToPlayZone,
    card: T,
    zoneCards: readonly T[],
    selected: SeatSelection | null,
  ): T[] =>
      selected?.zone === zone && selected.ids.has(card.id)
        ? zoneCards.filter((c) => selected.ids.has(c.id))
        : [card];

  const toggleTapped = (card: BattlefieldCardViewModel, selected: SeatSelection | null) => {
    const targets = targetsOf('battlefield', card, battlefieldDisplayList.filter((c) => !c.foreignKey), selected);
    const tapAll = targets.some((c) => !c.tapped);
    const ids = targets
      .filter((c) => c.tapped !== tapAll)
      .map((c) => Number(c.id))
      .filter(Number.isFinite);
    if (ids.length > 0) {
      cardCommands.setTapped(ids, tapAll);
    }
  };

  const clickToPlay = async (
    zone: ClickToPlayZone,
    card: PlayerCardViewModel,
    modifiers: ClickModifiers,
    selected: SeatSelection | null,
  ) => {
    if (!canAct || isAltOnly(modifiers)) {
      return;
    }
    if (zone === 'battlefield') {
      const onTable = battlefieldDisplayList.find((c) => !c.foreignKey && c.id === seatCardKey(card));
      if (onTable) {
        toggleTapped(onTable, selected);
      }
      return;
    }
    const zoneCards = zone === 'hand' ? handDisplayList : stackDisplayList;
    const targets = targetsOf(zone, card, zoneCards, clickPlaysAllSelected ? selected : null)
      .sort((a, b) => Number(b.id) - Number(a.id));
    const stillWanted = startWaiting();
    for (const target of targets) {
      await playCard(zone, target, modifiers.shiftKey, stillWanted);
    }
  };

  return {
    doubleClickToPlay,
    onCardActivate: (zone: ClickToPlayZone, card: PlayerCardViewModel) => {
      void clickToPlay(zone, card, NO_MODIFIERS, selection);
    },
    onCardDoubleClick: (zone: ClickToPlayZone, card: PlayerCardViewModel, e: ClickModifiers) => {
      if (doubleClickToPlay) {
        void clickToPlay(zone, card, e, selection);
      }
    },
    onCardClick: (
      zone: ClickToPlayZone,
      card: PlayerCardViewModel,
      e: ClickModifiers,
      selectionBefore: SeatSelection | null,
    ) => {
      if (!doubleClickToPlay) {
        void clickToPlay(zone, card, e, selectionBefore);
      }
    },
  };
}
