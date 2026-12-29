import { usePreference } from '@app/hooks';
import { useTranslation } from 'react-i18next';
import { useMemo, useRef } from 'react';
import { useStore } from 'react-redux';
import { games, type ZoneEntry } from '@cockatrice/datatrice';
import { useAppSelector, type RootState } from '@app/store';

import { useCanActFor } from '../../ui/CardVisualStateContext';
import { EMPTY_CARD_KEYS } from '../../ui/GameSelectionContext';
import { usePlayerSeatContext } from '../../ui/PlayerBoard/PlayerSeatContext';
import { toRecipient } from '../../ui/PlayerBoard/revealRecipient';
import { isCardTypeKnown, loadCardMeta } from '../../ui/PlayerBoard/useSeatCardMetadata';
import { resolveHandOrZoneCardMenu, type HandOrZoneCardMenuDeps } from '../CardContextMenu/handCardMenu.actions';
import { buildRelatedTokenItems } from '../CardContextMenu/relatedCardActions';
import { ContextMenuPopup } from '../ContextMenu/ContextMenu';
import { useGameId } from '../../ui/GameIdContext';
import { useStillWanted } from '../../../hooks/useStillWanted';
import { isHiddenZone } from '../../../utils/zones';
import { revealedCardsToSeatCards, zoneToSeatCards } from '../../ui/GameBoardCell/usePlayerSeatViewModel';

const seatCardsIn = (zone: ZoneEntry | undefined) =>
  isHiddenZone(zone) ? revealedCardsToSeatCards(zone?.revealedCards) : zoneToSeatCards(zone);

export default function HandCardMenu() {
  const { t } = useTranslation();
  const playToStack = usePreference('playToStack');
  const {
    cardCommands,
    cardMetaByName,
    closeSeatCardMenu,
    deckCount,
    gameSelection,
    handCardMenu,
    handDisplayList,
    menuOwnerId,
    openMoveXFromTopPrompt,
    pileCardMenu,
    relatedViewItemsFor,
    revealTargets,
    selection,
    setCardMetaByName,
    startAttach,
    startDrawArrow,
    setSelection,
    menuShortcut,
    tokenMetaByName,
    zoneCommands,
    zoneViewCardMenu,
  } = usePlayerSeatContext();
  const annotateTokens = usePreference('annotateTokens');
  const canModify = useCanActFor()(menuOwnerId);
  const gameId = useGameId();
  const viewCardMenu = zoneViewCardMenu ?? pileCardMenu;
  const zone = useAppSelector((state) => gameId != null && viewCardMenu
    ? games.Selectors.getZone(state, gameId, menuOwnerId, viewCardMenu.zone)
    : undefined);
  const zoneViewCards = useMemo(() => seatCardsIn(zone), [zone]);
  const store = useStore<RootState>();
  const startWaiting = useStillWanted();
  const waiting = useRef(new Map<string, () => boolean>());

  const withCardMeta: HandOrZoneCardMenuDeps['withCardMeta'] = (from, cards, send) => {
    if (cards.every((c) => isCardTypeKnown(cardMetaByName.get(c.name)))) {
      send([...cards], (name) => cardMetaByName.get(name));
      return;
    }
    // The server refuses a second move of a card that has gone, except in a hidden zone, where it takes the next card.
    const keyOf = (c: { id: string; name: string }) => JSON.stringify([from, c.id, c.name]);
    const asked = cards.filter((c) => !waiting.current.get(keyOf(c))?.());
    const stillWanted = startWaiting();
    asked.forEach((c) => waiting.current.set(keyOf(c), stillWanted));
    const names = [...new Set(asked.map((c) => c.name))];
    void Promise.all(names.map((name) => loadCardMeta(name, cardMetaByName, setCardMetaByName))).then((metas) => {
      if (!stillWanted()) {
        return;
      }
      asked.forEach((c) => waiting.current.delete(keyOf(c)));
      const metaByName = new Map(names.map((name, i) => [name, metas[i]]));
      const now = gameId == null ? undefined : games.Selectors.getZone(store.getState(), gameId, menuOwnerId, from);
      const stillThere = new Set(seatCardsIn(now).map(keyOf));
      send(asked.filter((c) => stillThere.has(keyOf(c))), (name) => metaByName.get(name));
    });
  };

  const menu = resolveHandOrZoneCardMenu({
    t,
    menu: handCardMenu ?? viewCardMenu,
    ownerId: menuOwnerId,
    menuShortcut,
    canModify,
    revealTargets,
    handCards: handDisplayList,
    zoneViewCards,
    handSelection: selection,
    setHandSelection: setSelection,
    selectedCardKeys: gameSelection?.selectedCardKeys ?? EMPTY_CARD_KEYS,
    setSelectedCardKeys: (keys) => gameSelection?.setSelectedCardKeys(keys),
    withCardMeta,
    idsArePositions: isHiddenZone(zone),
    deckSize: deckCount,
    playToStack,
    moveCards: zoneCommands.moveCards,
    revealCards: (zone, targetPlayerId, cardIds) => zoneCommands.reveal(zone, toRecipient(targetPlayerId), { cardIds }),
    cloneCard: cardCommands.clone,
    promptMoveXFromTop: openMoveXFromTopPrompt,
    startArrow: startDrawArrow,
    startAttach,
    relatedViewItems: relatedViewItemsFor,
    tokenItems: (name) =>
      buildRelatedTokenItems(t, cardMetaByName.get(name)?.related ?? [], tokenMetaByName, cardCommands.createToken, annotateTokens),
    close: closeSeatCardMenu,
  });
  return menu && <ContextMenuPopup {...menu} onClose={closeSeatCardMenu} />;
}
